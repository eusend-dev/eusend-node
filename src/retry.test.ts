import { describe, test, expect, afterAll, beforeEach } from 'bun:test'
import { Eusend } from './eusend'

type Seen = { method: string; path: string; idempotencyKey: string | null }
let seen: Seen[] = []
let script: Array<() => Response> = []

const server = Bun.serve({
  port: 0,
  fetch(req) {
    const url = new URL(req.url)
    seen.push({
      method: req.method,
      path: url.pathname,
      idempotencyKey: req.headers.get('idempotency-key'),
    })
    const next = script.shift()
    return next ? next() : Response.json({ id: 'em_1' })
  },
})

afterAll(() => server.stop(true))
beforeEach(() => {
  seen = []
  script = []
})

const client = (maxRetries?: number) =>
  new Eusend('eu_test_x', { baseUrl: `http://localhost:${server.port}`, maxRetries })

const rateLimited = (retryAfter = '0') => () =>
  Response.json(
    { error: 'Rate limit exceeded', code: 'RATE_LIMITED' },
    { status: 429, headers: { 'Retry-After': retryAfter } },
  )
const unavailable = () => () =>
  Response.json({ error: 'Service unavailable', code: 'INTERNAL_ERROR' }, { status: 503 })
const send = { from: 'a@example.com', to: 'b@example.com', subject: 'Hi', text: 'Hi' }

describe('retries', () => {
  test('a RATE_LIMITED 429 is retried after Retry-After', async () => {
    script = [rateLimited('1')]
    const started = Date.now()
    const res = await client().domains.list()
    expect(res.error).toBeNull()
    expect(seen).toHaveLength(2)
    expect(Date.now() - started).toBeGreaterThanOrEqual(950)
  })

  test('a send keeps one generated Idempotency-Key across its retries', async () => {
    script = [unavailable(), rateLimited()]
    const res = await client().emails.send(send)
    expect(res.data).toEqual({ id: 'em_1' })
    expect(seen).toHaveLength(3)
    const keys = new Set(seen.map((s) => s.idempotencyKey))
    expect(keys.size).toBe(1)
    expect(seen[0].idempotencyKey).toMatch(/^[0-9a-f-]{32,36}$/)
  })

  test('a caller key is used as-is', async () => {
    await client().batch.send([send], { idempotencyKey: 'order-42' })
    expect(seen[0].idempotencyKey).toBe('order-42')
  })

  test('each send call gets its own key', async () => {
    const c = client()
    await c.emails.send(send)
    await c.emails.send(send)
    expect(seen[0].idempotencyKey).not.toBe(seen[1].idempotencyKey)
  })

  test('a 5xx on a POST without a key is not retried', async () => {
    script = [unavailable()]
    const res = await client().domains.create({ name: 'example.com' } as never)
    expect(res.error?.statusCode).toBe(503)
    expect(seen).toHaveLength(1)
  })

  test('a 5xx on a GET is retried', async () => {
    script = [unavailable()]
    const res = await client().domains.list()
    expect(res.error).toBeNull()
    expect(seen).toHaveLength(2)
  })

  test('a quota 429 is not retried', async () => {
    script = [
      () =>
        Response.json(
          { error: 'Monthly limit reached', code: 'MONTHLY_LIMIT_EXCEEDED' },
          { status: 429 },
        ),
    ]
    const res = await client().emails.send(send)
    expect(res.error?.name).toBe('MONTHLY_LIMIT_EXCEEDED')
    expect(seen).toHaveLength(1)
  })

  test('a Retry-After past a minute returns the 429 instead of waiting', async () => {
    script = [rateLimited('300')]
    const res = await client().domains.list()
    expect(res.error?.name).toBe('RATE_LIMITED')
    expect(res.headers?.['retry-after']).toBe('300')
    expect(seen).toHaveLength(1)
  })

  test('gives up after maxRetries and returns the last error', async () => {
    script = [rateLimited(), rateLimited(), rateLimited(), rateLimited()]
    const res = await client().domains.list()
    expect(res.error?.name).toBe('RATE_LIMITED')
    expect(seen).toHaveLength(3)
  })

  test('maxRetries: 0 turns retries and generated keys off', async () => {
    script = [rateLimited()]
    const res = await client(0).emails.send(send)
    expect(res.error?.name).toBe('RATE_LIMITED')
    expect(seen).toHaveLength(1)
    expect(seen[0].idempotencyKey).toBeNull()
  })

  test('a network failure that outlasts the retries returns application_error', async () => {
    const dead = Bun.serve({ port: 0, fetch: () => new Response('') })
    const port = dead.port
    dead.stop(true)
    const c = new Eusend('eu_test_x', { baseUrl: `http://localhost:${port}`, maxRetries: 1 })
    const res = await c.emails.send(send)
    expect(res.error?.name).toBe('application_error')
  })
})
