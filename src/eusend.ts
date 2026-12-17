import type { EusendError, EusendResponse } from './interfaces'
import { Emails } from './emails'
import { Batch } from './batch'
import { Domains } from './domains'
import { ApiKeys } from './api-keys'
import { Audiences } from './audiences'
import { ContactProperties } from './contact-properties'
import { Topics } from './topics'
import { Templates } from './templates'
import { Webhooks } from './webhooks'
import { Broadcasts } from './broadcasts'
import { Suppressions } from './suppressions'
import { ReputationResource } from './reputation'
import { Inbound } from './inbound'

const DEFAULT_BASE_URL = 'https://api.eusend.dev'
const SDK_VERSION = '0.26.2'

const DEFAULT_MAX_RETRIES = 2
// A Retry-After past this is a quota, not a blip: return the 429 instead of hanging the caller.
const MAX_RETRY_AFTER_MS = 60_000
const MAX_BACKOFF_MS = 8_000

export interface EusendOptions {
  baseUrl?: string
  /**
   * How many times a failed request is retried. Default 2; 0 turns retries off.
   *
   * A `RATE_LIMITED` 429 is always retried, after the `Retry-After` the API sends. A network
   * failure or a 5xx is retried only when repeating the request cannot do anything twice: a
   * GET, or a request carrying an `Idempotency-Key`. `emails.send` and `batch.send` add a key
   * when you pass none, so sends are retried too.
   */
  maxRetries?: number
}

function retryDelayMs(attempt: number, retryAfter: string | null): number {
  const seconds = retryAfter == null ? NaN : Number(retryAfter)
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000
  const backoff = Math.min(MAX_BACKOFF_MS, 500 * 2 ** attempt)
  return backoff / 2 + Math.random() * (backoff / 2)
}

function isRetryableStatus(status: number, code: string | undefined): boolean {
  return (status === 429 && code === 'RATE_LIMITED') || status === 500 || status >= 502
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export class Eusend {
  readonly baseUrl: string
  readonly maxRetries: number
  private readonly apiKey: string

  readonly emails: Emails
  /** Batch sending — `client.batch.send([...])`. Mirrors Resend's `resend.batch.send()`. */
  readonly batch: Batch
  readonly domains: Domains
  readonly apiKeys: ApiKeys
  readonly audiences: Audiences
  /** The org's declared contact properties — `client.contactProperties.list()`. */
  readonly contactProperties: ContactProperties
  /** Subscription topics — `client.topics.list()`. */
  readonly topics: Topics
  readonly templates: Templates
  readonly webhooks: Webhooks
  readonly broadcasts: Broadcasts
  readonly suppressions: Suppressions
  readonly reputation: ReputationResource
  readonly inbound: Inbound

  constructor(key?: string, options?: EusendOptions) {
    const apiKey =
      key ?? (typeof process !== 'undefined' ? process.env['EUSEND_API_KEY'] : undefined)
    if (!apiKey) {
      throw new Error(
        'Missing Eusend API key. Pass it to the constructor or set the EUSEND_API_KEY environment variable.',
      )
    }
    this.apiKey = apiKey
    this.baseUrl = options?.baseUrl ?? DEFAULT_BASE_URL
    this.maxRetries = Math.max(0, Math.floor(options?.maxRetries ?? DEFAULT_MAX_RETRIES))

    this.emails = new Emails(this)
    this.batch = new Batch(this)
    this.domains = new Domains(this)
    this.apiKeys = new ApiKeys(this)
    this.audiences = new Audiences(this)
    this.contactProperties = new ContactProperties(this)
    this.topics = new Topics(this)
    this.templates = new Templates(this)
    this.webhooks = new Webhooks(this)
    this.broadcasts = new Broadcasts(this)
    this.suppressions = new Suppressions(this)
    this.reputation = new ReputationResource(this)
    this.inbound = new Inbound(this)
  }

  async fetchRequest<T>(
    path: string,
    init: RequestInit = {},
    extraHeaders: Record<string, string> = {},
    // Not every successful endpoint answers with JSON — the suppression export returns
    // CSV. Parsing that as JSON throws inside the try below, which would surface a
    // perfectly good download as "Network request failed".
    parse: 'json' | 'text' | 'bytes' = 'json',
  ): Promise<EusendResponse<T>> {
    if (
      !path.startsWith('/') ||
      path.startsWith('//') ||
      /[\\#]|(?:^|\/)(?:\.|%2e){1,2}(?=\/|$)/i.test(path.split('?')[0])
    ) {
      return {
        data: null,
        error: { message: 'Invalid resource path', statusCode: null, name: 'application_error' },
        headers: null,
      }
    }
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.apiKey}`,
      'Content-Type': 'application/json',
      'User-Agent': `eusend-node/${SDK_VERSION}`,
      ...extraHeaders,
    }

    const method = (init.method ?? 'GET').toUpperCase()
    const repeatable = method === 'GET' || 'Idempotency-Key' in headers

    for (let attempt = 0; ; attempt++) {
      const canRetry = attempt < this.maxRetries
      let res: Response
      try {
        res = await fetch(`${this.baseUrl}${path}`, { ...init, headers, redirect: 'error' })
      } catch {
        if (canRetry && repeatable) {
          await sleep(retryDelayMs(attempt, null))
          continue
        }
        return {
          data: null,
          error: {
            message: 'Network request failed. The request could not be resolved.',
            statusCode: null,
            name: 'application_error',
          },
          headers: null,
        }
      }

      const responseHeaders = Object.fromEntries(res.headers.entries())

      if (!res.ok) {
        let error: EusendError
        try {
          const json = (await res.json()) as { error?: string; code?: string }
          error = {
            message: json.error ?? 'Unknown error',
            statusCode: res.status,
            name: (json.code as EusendError['name']) ?? 'INTERNAL_ERROR',
          }
        } catch {
          error = { message: 'Request failed', statusCode: res.status, name: 'INTERNAL_ERROR' }
        }
        if (
          canRetry &&
          isRetryableStatus(res.status, error.name) &&
          (res.status === 429 || repeatable)
        ) {
          const delay = retryDelayMs(attempt, res.headers.get('retry-after'))
          if (delay <= MAX_RETRY_AFTER_MS) {
            await sleep(delay)
            continue
          }
        }
        return { data: null, error, headers: responseHeaders }
      }

      try {
        if (
          parse !== 'bytes' &&
          (res.status === 204 || res.headers.get('content-length') === '0')
        ) {
          return { data: {} as T, error: null, headers: responseHeaders }
        }

        const data = (
          parse === 'bytes'
            ? new Uint8Array(await res.arrayBuffer())
            : parse === 'text'
              ? await res.text()
              : await res.json()
        ) as T
        return { data, error: null, headers: responseHeaders }
      } catch {
        return {
          data: null,
          error: {
            message: 'Network request failed. The request could not be resolved.',
            statusCode: null,
            name: 'application_error',
          },
          headers: null,
        }
      }
    }
  }

  get<T>(path: string, extraHeaders?: Record<string, string>): Promise<EusendResponse<T>> {
    return this.fetchRequest<T>(path, { method: 'GET' }, extraHeaders)
  }

  post<T>(
    path: string,
    body?: unknown,
    extraHeaders?: Record<string, string>,
  ): Promise<EusendResponse<T>> {
    return this.fetchRequest<T>(
      path,
      { method: 'POST', body: body != null ? JSON.stringify(body) : undefined },
      extraHeaders,
    )
  }

  patch<T>(path: string, body?: unknown): Promise<EusendResponse<T>> {
    return this.fetchRequest<T>(path, {
      method: 'PATCH',
      body: body != null ? JSON.stringify(body) : undefined,
    })
  }

  put<T>(path: string, body?: unknown): Promise<EusendResponse<T>> {
    return this.fetchRequest<T>(path, {
      method: 'PUT',
      body: body != null ? JSON.stringify(body) : undefined,
    })
  }

  delete<T>(path: string): Promise<EusendResponse<T>> {
    return this.fetchRequest<T>(path, { method: 'DELETE' })
  }
}
