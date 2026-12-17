import { expect, test } from 'bun:test'
import { Eusend } from './eusend'

test('resource IDs are validated before fetch and filters cannot change the operation', async () => {
  const calls: string[] = []
  const server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch(req) {
      calls.push(req.method + ' ' + req.url)
      return Response.json({})
    },
  })
  try {
    const baseUrl = 'http://127.0.0.1:' + server.port
    const sdk = new Eusend('test', { baseUrl, maxRetries: 0 })
    const id = crypto.randomUUID()
    for (const value of ['..', 'bad/id', 'bad\\id', '%2e%2e', 'id?x', 'id#x', '']) {
      expect((await sdk.domains.verify(value)).error).toBeTruthy()
      expect((await sdk.audiences.getContact(id, value)).error).toBeTruthy()
      expect((await sdk.inbound.attachment(value, 0)).error).toBeTruthy()
    }
    expect(calls).toEqual([])
    await sdk.domains.verify(id)
    await sdk.audiences.listContacts(id, { search: 'x&y' })
    expect(calls).toEqual([
      'POST ' + baseUrl + '/domains/' + id + '/verify',
      'GET ' + baseUrl + '/audiences/' + id + '/contacts?search=x%26y',
    ])
  } finally {
    server.stop(true)
  }
})
