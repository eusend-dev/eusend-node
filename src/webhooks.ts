import { resourcePath } from './resource-path'
import type { Eusend } from './eusend'
import type { EusendResponse } from './interfaces'

export type WebhookEvent =
  | 'email.sent'
  | 'email.delivered'
  | 'email.delivery_delayed'
  | 'email.bounced'
  | 'email.complained'
  | 'email.opened'
  | 'email.clicked'
  | 'email.failed'
  | 'email.suppressed'
  | 'email.received'
  | 'contact.unsubscribed'
  | 'account.reputation_changed'
  | '*'

export interface CreateWebhookOptions {
  /** Public HTTPS URL without embedded credentials. */
  url: string
  events: WebhookEvent[]
}

export interface UpdateWebhookOptions {
  /** Public HTTPS URL without embedded credentials. */
  url?: string
  events?: WebhookEvent[]
  /** `false` pauses the endpoint; `true` re-enables a paused or auto-disabled one. */
  enabled?: boolean
}

export interface WebhookDelivery {
  id: string
  webhookId: string
  emailId: string | null
  eventType: string
  payload: Record<string, unknown>
  /** `failed` and `delivered` deliveries can be redelivered. */
  status: 'pending' | 'attempting' | 'delivered' | 'failed'
  responseStatus: number | null
  attempts: number
  createdAt: string
  lastAttemptAt: string | null
}

export interface Webhook {
  id: string
  /** Only the origin is returned in test mode. */
  url: string
  events: WebhookEvent[]
  /** When the endpoint stopped receiving events; `null` while active. */
  disabledAt: string | null
  /** `failing` after three days of failed deliveries, `manual` when paused. */
  disabledReason: 'failing' | 'manual' | null
  createdAt: string
}

export interface WebhookTestResponse {
  /** The id of the test delivery, as it appears in the webhook's deliveries. */
  id: string
}

export interface WebhookRedeliveryResponse {
  /** The delivery id, unchanged: the redelivery repeats the original `webhook-id` header. */
  id: string
}

export interface RedeliverFailedWebhookDeliveriesOptions {
  /** Redeliver failed deliveries created at or after this time. */
  since: Date | string
}

export interface RedeliverFailedWebhookDeliveriesResponse {
  /** Deliveries queued by this call, at most 1,000, oldest first. */
  queued: number
  /** Failed deliveries in the range still waiting. Call again to queue the next batch. */
  remaining: number
}

export interface WebhookWithDeliveries extends Webhook {
  deliveries: WebhookDelivery[]
}

export interface CreateWebhookResponse extends Webhook {
  secret: string
}

export interface WebhookSecretResponse {
  secret: string
}

export class Webhooks {
  constructor(private readonly client: Eusend) {}

  create(options: CreateWebhookOptions): Promise<EusendResponse<CreateWebhookResponse>> {
    return this.client.post<CreateWebhookResponse>('/webhooks', {
      url: options.url,
      events: options.events,
    })
  }

  async list(): Promise<EusendResponse<Webhook[]>> {
    const res = await this.client.get<{ data: Webhook[] }>('/webhooks')
    if (res.error) return res
    return { data: res.data.data, error: null, headers: res.headers }
  }

  get(id: string): Promise<EusendResponse<WebhookWithDeliveries>> {
    return this.client.get<WebhookWithDeliveries>(resourcePath`/webhooks/${id}`)
  }

  update(id: string, options: UpdateWebhookOptions): Promise<EusendResponse<Webhook>> {
    return this.client.patch<Webhook>(resourcePath`/webhooks/${id}`, {
      url: options.url,
      events: options.events,
      enabled: options.enabled,
    })
  }

  /** The endpoint's current signing secret. */
  getSecret(id: string): Promise<EusendResponse<WebhookSecretResponse>> {
    return this.client.get<WebhookSecretResponse>(resourcePath`/webhooks/${id}/secret`)
  }

  /** Replace the signing secret. Takes effect immediately — the previous secret stops verifying. */
  rotateSecret(id: string): Promise<EusendResponse<CreateWebhookResponse>> {
    return this.client.post<CreateWebhookResponse>(resourcePath`/webhooks/${id}/rotate-secret`)
  }

  /** Send one signed `webhook.test` event to the endpoint. Works on a disabled endpoint. */
  test(id: string): Promise<EusendResponse<WebhookTestResponse>> {
    return this.client.post<WebhookTestResponse>(resourcePath`/webhooks/${id}/test`)
  }

  /**
   * Send a failed or delivered delivery to the endpoint again, attempted once. It keeps its
   * `webhook-id`, so a handler that deduplicates on it processes the event once. Needs a live
   * full-access key; refused with `CONFLICT` while the endpoint is disabled.
   */
  redeliver(id: string, deliveryId: string): Promise<EusendResponse<WebhookRedeliveryResponse>> {
    return this.client.post<WebhookRedeliveryResponse>(
      resourcePath`/webhooks/${id}/deliveries/${deliveryId}/redeliver`,
    )
  }

  /**
   * Queue every failed delivery since `since` again, oldest first, up to 1,000 per call.
   * Repeat while `remaining` is above zero. Skips test events and event types the endpoint
   * no longer subscribes to.
   */
  redeliverFailed(
    id: string,
    options: RedeliverFailedWebhookDeliveriesOptions,
  ): Promise<EusendResponse<RedeliverFailedWebhookDeliveriesResponse>> {
    const since = options.since instanceof Date ? options.since.toISOString() : options.since
    return this.client.post<RedeliverFailedWebhookDeliveriesResponse>(
      resourcePath`/webhooks/${id}/deliveries/redeliver`,
      { since },
    )
  }

  delete(id: string): Promise<EusendResponse<Record<string, never>>> {
    return this.client.delete<Record<string, never>>(resourcePath`/webhooks/${id}`)
  }
}
