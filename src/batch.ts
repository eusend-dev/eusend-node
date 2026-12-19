import type { Eusend } from './eusend'
import { generateIdempotencyKey } from './idempotency'
import type { EusendResponse } from './interfaces'
import {
  toApiPayload,
  type SendEmailOptions,
  type SendEmailRequestOptions,
  type BatchSendResponse,
} from './emails'

/**
 * Batch sending — `eusend.batch.send([...])`. The method path mirrors Resend's
 * `resend.batch.send([...])`, so migrating is a mechanical `resend` → `eusend` rename.
 * The HTTP body is a top-level array of email objects (POST /emails/batch), up to 100
 * per request. As with Resend, attachments and `scheduledAt` are not supported on the
 * batch endpoint — send those individually via `emails.send`.
 *
 * Validation and quota checks can reject the entire request. On success, check each
 * item for an id or an error code.
 *
 * Retry the full unchanged array with the same idempotencyKey while the original email
 * records exist. A subset of confirmed failures needs a new key because items are keyed
 * by position. The SDK supplies a key per call by default when retries are enabled.
 */
export class Batch {
  constructor(private readonly client: Eusend) {}

  async send(
    emails: SendEmailOptions[],
    requestOptions?: SendEmailRequestOptions,
  ): Promise<EusendResponse<BatchSendResponse>> {
    const extraHeaders: Record<string, string> = {}
    const idempotencyKey =
      requestOptions?.idempotencyKey ??
      (this.client.maxRetries > 0 ? generateIdempotencyKey() : undefined)
    if (idempotencyKey) extraHeaders['Idempotency-Key'] = idempotencyKey
    const payloads = await Promise.all(emails.map(toApiPayload))
    return this.client.post<BatchSendResponse>('/emails/batch', payloads, extraHeaders)
  }
}
