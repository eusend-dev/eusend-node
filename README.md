# eusend

Official Node.js SDK for the [Eusend](https://eusend.dev) API — the EU-native transactional email platform.

```bash
npm install @eusend_dev/sdk
# or
bun add @eusend_dev/sdk
```

---

## Getting started

Use a test key to simulate the examples with `example.com` recipients. For real
delivery, use a live key, a verified sender and an inbox you control. Managing
contacts and sending broadcasts require a full-access live key.

```ts
import { Eusend } from '@eusend_dev/sdk'

const client = new Eusend('eu_test_...')
```

Your API key can also be set via the `EUSEND_API_KEY` environment variable, in which case the constructor argument can be omitted:

```ts
const client = new Eusend()
```

---

## Emails

### Send an email

```ts
const { data, error } = await client.emails.send({
  // `from` accepts a bare email or a display-name form: `Acme <you@yourdomain.com>`
  from: 'Acme <you@yourdomain.com>',
  to: 'user@example.com',
  subject: 'Hello',
  html: '<p>Hello world</p>',
  text: 'Hello world',
})

console.log(data?.id) // 9a8b7c6d-5e4f-4a3b-8c1d-0e9f8a7b6c5d (UUID)
```

#### Options

| Field         | Type                      | Description                                                                                                       |
| ------------- | ------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `from`        | `string`                  | Sender address — a bare email or display-name form (`Acme <you@yourdomain.com>`). Verify your domain for live delivery. |
| `to`          | `string \| string[]`      | Recipient(s). Maximum 50.                                                                                         |
| `cc`          | `string \| string[]`      | CC recipient(s). Maximum 50.                                                                                      |
| `bcc`         | `string \| string[]`      | BCC recipient(s). Maximum 50.                                                                                     |
| `replyTo`     | `string \| string[]`      | Reply-to address(es). Maximum 50.                                                                                 |
| `subject`     | `string`                  | Email subject                                                                                                     |
| `html`        | `string`                  | HTML body                                                                                                         |
| `text`        | `string`                  | Plain text body                                                                                                   |
| `templateId`  | `string`                  | ID of a saved template                                                                                            |
| `variables`   | `Record<string, unknown>` | Template variable substitutions                                                                                   |
| `headers`     | `Record<string, string>`  | Custom email headers, written into the outbound message. Header names and values may not contain line breaks.     |
| `trackOpens`  | `boolean`                 | Track open events. Omit to use your organization default (off unless changed)                                     |
| `trackClicks` | `boolean`                 | Track click events. Omit to use your organization default (off unless changed)                                    |

At least one of `html`, `react`, `text`, or `templateId` is required.

### Send with React Email

Pass a React Email component via the `react` field. The SDK renders it to HTML locally before sending — the JSX source never travels over the wire.

```tsx
import { Eusend } from '@eusend_dev/sdk'
import { WelcomeEmail } from './emails/welcome'

const client = new Eusend()

await client.emails.send({
  from: 'hello@yourdomain.com',
  to: 'user@example.com',
  subject: 'Welcome',
  react: <WelcomeEmail name="Jane" />,
})
```

Requires `react` and `@react-email/render` as peer dependencies:

```bash
npm install react @react-email/render
```

If you prefer to render yourself, pass the resulting HTML via `html` instead — useful when you want one rendered template to serve multiple sends.

### Idempotent sends

Pass your own stable idempotency key when your code might repeat a send.
When retries are enabled and no key is supplied, the SDK generates one per
call for its automatic retries. The original ID is returned only while the
[email record exists](https://eusend.dev/docs/reference/plans#retention).
After cleanup the same key can send again.

```ts
const { data } = await client.emails.send(
  {
    from: 'you@yourdomain.com',
    to: 'user@example.com',
    subject: 'Your receipt',
    html: '<p>Thanks for your order.</p>',
  },
  { idempotencyKey: `receipt-${orderId}` },
)
```

### Send a batch

Up to 100 emails in a single request.

```ts
const { data, error } = await client.batch.send([
  {
    from: 'you@yourdomain.com',
    to: 'alice@example.com',
    subject: 'Hello Alice',
    html: '<p>Hi Alice</p>',
  },
  {
    from: 'you@yourdomain.com',
    to: 'bob@example.com',
    subject: 'Hello Bob',
    html: '<p>Hi Bob</p>',
  },
])

if (error) throw new Error(error.message)
for (const item of data.data) {
  if ('id' in item) console.log('queued', item.id)
  else console.error(item.code, item.error)
}
```

Validation or quota checks can reject the entire batch. On success, inspect
each item. Retry the full, unchanged array in the same order with the original
key. Each item is keyed by position, so use a new key if submitting only
confirmed failures. See [batch retries](https://eusend.dev/docs/emails/batch#idempotency).

```ts
await client.batch.send(emails, { idempotencyKey: `digest-${runId}` })
```

### Retrieve an email

```ts
const { data } = await client.emails.get('9a8b7c6d-5e4f-4a3b-8c1d-0e9f8a7b6c5d')

console.log(data?.status) // 'delivered'
console.log(data?.events) // [{ type: 'sent', ... }, { type: 'delivered', ... }]
```

### List emails

```ts
const { data } = await client.emails.list({ limit: 20 })

console.log(data?.data) // array of emails
console.log(data?.nextCursor) // pass as cursor to fetch the next page
```

#### Filtering

```ts
// By status
await client.emails.list({ status: 'delivered' })

// By sender
await client.emails.list({ from: 'you@yourdomain.com' })

// By recipient
await client.emails.list({ to: 'user@example.com' })

// Pagination
await client.emails.list({ limit: 50, cursor: data.nextCursor })
```

Available statuses: `queued` `sending` `sent` `delivered` `bounced` `complained` `suppressed` `failed`

---

## Domains

### Add a domain

```ts
const { data } = await client.domains.create('yourdomain.com')

// DNS records to add to your domain
console.log(data?.dkim) // { type: 'TXT', name: 'eusend._domainkey.yourdomain.com', value: '...' }
console.log(data?.spf) // { type: 'TXT', name: 'yourdomain.com', value: '...' }
console.log(data?.dmarc) // { type: 'TXT', name: '_dmarc.yourdomain.com', value: '...' }
```

### Verify a domain

After adding the DNS records, trigger verification:

```ts
await client.domains.verify(domainId)
```

### List domains

```ts
const { data } = await client.domains.list()
// [{ id, name, status: 'verified', createdAt }]
```

### Get a domain

```ts
const { data } = await client.domains.get(domainId)
// { id, name, dkimPublicKey, dkimSelector, status, createdAt, verifiedAt }
```

### Delete a domain

```ts
const { data } = await client.domains.delete(domainId)
// { message, canceled_scheduled_emails }
```

Scheduled emails from the domain are canceled, since it can no longer send them.

### Receive mail on a domain

```ts
const { data } = await client.domains.enableInbound(domainId, { subdomain: 'in' })
// { host: 'in.yourdomain.com', record: { type: 'MX', name: 'in.yourdomain.com', value: 'inbound.eusend.dev', priority: 10 }, mxPublished: false }

await client.domains.disableInbound(domainId)
```

---

## Inbound

Custom receiving MX records are monitored every five minutes. The workspace owner is emailed
on discovery, confirmed loss, and restoration. Temporary DNS failures do not trigger loss notices.

Every paid workspace receives mail at any address on its own `eusend.app` host, and on the
domains you turn receiving on for. Each message arrives as an `email.received` webhook; fetch
the content with `inbound.get()`.

```ts
const { data: address } = await client.inbound.address()
// { host: '3e44228d8f38.eusend.app', address: 'anything@3e44228d8f38.eusend.app', status: 'active', active: true }

const { data: page } = await client.inbound.list({ limit: 20, order: 'asc' })

const { data: email } = await client.inbound.get(inboundEmailId)
// { from, to, subject, text, html, headers, attachments, authentication, replyToEmailId, ... }

const { data: pdf } = await client.inbound.attachment(inboundEmailId, 0) // Uint8Array
const { data: eml } = await client.inbound.raw(inboundEmailId) // Uint8Array, message/rfc822
```

Received mail is written by whoever sent it. Check `authentication.dmarc` before trusting the
`from` address, and treat the body as untrusted input.

---

## API Keys

### Create an API key

```ts
const { data } = await client.apiKeys.create({ name: 'Production' })

console.log(data?.key) // eu_live_... — only returned once, store it securely
```

Pass `testMode: true` to create a sandbox key. Emails sent with a test key are accepted and tracked but never delivered.

```ts
const { data } = await client.apiKeys.create({ name: 'Sandbox', testMode: true })
// data.key → 'eu_test_...'
```

### Scoping a key

`permission` defaults to `'full_access'` — every resource. `'sending_access'` limits the key to sending email (plus rescheduling and canceling a scheduled send); every other endpoint, including reading your email logs, returns `403 FORBIDDEN`.

```ts
await client.apiKeys.create({ name: 'App server', permission: 'sending_access' })
```

A sending-access key can additionally be pinned to one sending domain. Sends from any other domain are rejected. `domainId` is only valid with `permission: 'sending_access'`.

```ts
await client.apiKeys.create({
  name: 'Billing service',
  permission: 'sending_access',
  domainId,
})
```

Deleting a domain revokes every key restricted to it.

### List API keys

```ts
const { data } = await client.apiKeys.list()
// [{ id, name, prefix, testMode, permission, domainId, domainName, createdAt, lastUsedAt }]
```

The full key is never returned after creation — only the prefix (e.g. `eu_live_Lx_e`).

### Delete an API key

```ts
await client.apiKeys.delete(keyId)
```

---

## Audiences & Contacts

### Create an audience

```ts
const { data } = await client.audiences.create('Newsletter')
const audienceId = data!.id
```

### List audiences

```ts
const { data } = await client.audiences.list()
// [{ id, name, createdAt, contactCount }]
```

### Retrieve an audience

```ts
const { data } = await client.audiences.get(audienceId)
// { id, name, createdAt, updatedAt, contactCount }
```

### Rename an audience

```ts
await client.audiences.update(audienceId, { name: 'Product updates' })
```

### Delete an audience

```ts
await client.audiences.delete(audienceId)
```

### Add a contact

```ts
const { data } = await client.audiences.createContact(audienceId, {
  email: 'user@example.com',
  firstName: 'Jane',
  lastName: 'Smith',
  // Custom properties become {{plan}} and {{company}} in a broadcast body.
  properties: { plan: 'pro', company: 'Acme' },
})
```

If a contact with that email already exists in the audience, it will be updated instead.

Property names are lowercase letters, digits and underscores starting with a letter (20
per contact, values up to 500 characters). `email`, `name`, `first_name`, `last_name`,
`full_name` and `unsubscribe_url` are built in and are rejected as property names. `createContact` and
`updateContact` replace the whole `properties` object; `batchCreateContacts` merges.

### Bulk import contacts

Up to 1,000 contacts per call. Existing contacts are upserted.

```ts
const { data } = await client.audiences.batchCreateContacts(audienceId, {
  contacts: [
    { email: 'alice@example.com', firstName: 'Alice' },
    { email: 'bob@example.com', firstName: 'Bob' },
  ],
})

console.log(data?.count) // 2
```

### List contacts

```ts
const { data } = await client.audiences.listContacts(audienceId, { limit: 100 })

// Filter by subscription status
await client.audiences.listContacts(audienceId, { subscribed: true })
await client.audiences.listContacts(audienceId, { subscribed: false })

// Search by email
await client.audiences.listContacts(audienceId, { search: 'gmail.com' })

// Pagination
await client.audiences.listContacts(audienceId, { cursor: data.nextCursor })
```

### Get a contact

```ts
const { data } = await client.audiences.getContact(audienceId, contactId)
// { id, audienceId, email, firstName, lastName, status, unsubscribedAt, createdAt, updatedAt }
```

### Update a contact

```ts
// Update name
await client.audiences.updateContact(audienceId, contactId, {
  firstName: 'Janet',
})

// Unsubscribe
await client.audiences.updateContact(audienceId, contactId, {
  unsubscribed: true,
})

// Re-subscribe
await client.audiences.updateContact(audienceId, contactId, {
  unsubscribed: false,
})
```

### Delete a contact

```ts
await client.audiences.deleteContact(audienceId, contactId)
```

---

## Contact properties

The custom fields your contacts carry — the `{{variables}}` a broadcast can personalize on.

Declaring a property is optional: one you send on a contact without ever declaring it
registers itself as a `string`, so existing code needs no changes. Declaring it is what
gives it a type and a fallback value.

### Declare a property

```ts
await client.contactProperties.create({
  key: 'plan',
  type: 'string', // or 'number' — a write-time check, not formatting
  fallbackValue: 'free', // rendered for contacts with no value of their own
})
```

### List properties

```ts
const { data } = await client.contactProperties.list()
// [{ id, key, type, fallbackValue, createdAt, updatedAt }]
```

### Update a property

```ts
await client.contactProperties.update(propertyId, { fallbackValue: 'trial' })
```

The fallback is the only mutable field. Renaming or retyping would have to rewrite every
contact *and* every broadcast body spelling `{{old_key}}`, so both are a delete and a
create.

### Delete a property

```ts
const { data } = await client.contactProperties.delete(propertyId)
// { deleted: true, contactsUpdated: 1240 }
```

Deletes the definition **and** strips the key from every contact in the organization. Not
undoable.

---

## Suppressions

Addresses the account will not send to. Hard bounces and spam complaints are added
automatically; these methods cover the ones you manage yourself. A send to a suppressed
address is skipped and recorded with status `suppressed`; if every recipient is
suppressed the send fails with `ALL_SUPPRESSED`.

Test-mode keys can neither read nor modify the list.

### List suppressions

```ts
const { data } = await client.suppressions.list({ reason: 'bounce', limit: 50 })
// { data: [{ id, email, reason, created_at }], next_cursor: null }

// Everything suppressed at one domain
await client.suppressions.list({ email: '@acme.com' })
```

### Suppress an address

```ts
await client.suppressions.create({ email: 'opted-out@example.com' })
```

If the address is already suppressed the existing entry is returned unchanged — a manual
add never rewrites a real bounce or complaint.

### Import a list

Up to 1,000 addresses per call. Items may be bare strings or objects, so a column lifted
straight out of a CSV works as-is. Import before your first send when migrating, so
addresses that already bounced elsewhere don't get a fresh attempt from a new IP.

```ts
const { data } = await client.suppressions.import([
  'one@example.com',
  { email: 'two@example.com', reason: 'complaint' },
])

console.log(data?.count) // written
console.log(data?.already_suppressed) // were already on the list
console.log(data?.duplicates) // repeated rows collapsed
```

### Remove an address

```ts
await client.suppressions.remove('invalid@example.com') // or the entry id
```

### Export

```ts
const { data: csv } = await client.suppressions.export()
// "email,reason,created_at\n..."
```

## Reputation

Your bounce and complaint rates exactly as the sending limits judge them: what counted, what did not, and how far you are from a halved daily limit or a pause. Not available to sending-only keys.

```ts
const { data } = await client.reputation.get()
// data.state: 'healthy' | 'warning' | 'limited' | 'paused'
if (data?.next?.bounces != null && data.next.bounces <= 3) {
  console.warn(`${data.next.bounces} more bounces would move this account to ${data.next.state}`)
}
```

## Templates

Templates let you define reusable email layouts with `{{variable}}` placeholders that are substituted at send time.

> **Variable values are HTML-escaped.** A value you pass in `variables` is inserted as text, not markup — `{{name}}` with `"<b>Jane</b>"` renders the literal characters, not bold text. Put any HTML structure (links, formatting) in the template `html` itself, not in the variable values.

### Create a template (HTML)

```ts
const { data } = await client.templates.create({
  name: 'Welcome email',
  subject: 'Welcome, {{name}}!',
  html: '<h1>Hi {{name}}</h1><p>Welcome to {{product}}.</p>',
})
```

### Create a template (React Email)

Pass a React Email component via `react`. The SDK renders it to HTML locally before submitting — the JSX source never travels over the wire.

```tsx
import { OrderConfirmation } from './emails/order-confirmation'

const { data } = await client.templates.create({
  name: 'Order confirmation',
  subject: 'Your order {{order_id}} is confirmed',
  react: <OrderConfirmation />,
})
```

Use `{{variable}}` placeholders anywhere in your React component; they pass through to the rendered HTML and are substituted at send time when you provide `variables`. If you'd rather render yourself, pass `html` instead.

### Send using a template

```ts
await client.emails.send({
  from: 'you@yourdomain.com',
  to: 'user@example.com',
  templateId: data!.id,
  variables: {
    first_name: 'Jane',
    order_id: 'ORD-1234',
  },
})
```

### List, get, update, delete

```ts
await client.templates.list()
await client.templates.get(templateId)
await client.templates.update(templateId, { name: 'New name', subject: 'New subject' })
const { data: html } = await client.templates.preview(templateId, { first_name: 'Alex' }) // rendered HTML
await client.templates.delete(templateId)
```

---

## Webhooks

Receive real-time events when email statuses change.

### Create a webhook

```ts
const { data } = await client.webhooks.create({
  url: 'https://yourapp.com/webhooks/eusend',
  events: ['email.sent', 'email.delivered', 'email.bounced', 'email.complained'],
})

console.log(data?.secret) // signing secret — store it securely; getSecret() reads it again
```

Pass `'*'` in the events array to subscribe to all events.

Available events: `email.sent` `email.delivered` `email.delivery_delayed` `email.bounced` `email.complained` `email.opened` `email.clicked` `email.failed` `email.suppressed` `email.received` `contact.unsubscribed` `account.reputation_changed`

**Endpoint requirements:** the `url` must be a public HTTPS endpoint without embedded credentials — private, loopback, and internal addresses are rejected, both at creation and (after DNS resolution) before each delivery. Your endpoint must respond directly with a `2xx`; redirects (`3xx`) are not followed and are treated as a failed delivery.

Test credentials see only the webhook origin and deliveries for test sends. Test sends ignore live suppressions.

### Verifying webhook signatures

Every delivery is signed with HMAC-SHA256. Verify the signature before processing:

```ts
import { createHmac, timingSafeEqual } from 'crypto'

async function verifyWebhook(req: Request, secret: string): Promise<boolean> {
  const webhookId = req.headers.get('webhook-id') ?? ''
  const timestamp = req.headers.get('webhook-timestamp') ?? ''
  const signature = req.headers.get('webhook-signature') ?? ''

  const body = await req.text()
  const expected =
    'v1,' +
    createHmac('sha256', secret).update(`${webhookId}.${timestamp}.${body}`).digest('base64')

  return timingSafeEqual(Buffer.from(signature), Buffer.from(expected))
}
```

### List, get, update, delete

```ts
await client.webhooks.list()
await client.webhooks.get(webhookId) // includes recent deliveries
await client.webhooks.update(webhookId, { events: ['email.bounced'] })
await client.webhooks.update(webhookId, { enabled: true }) // re-enable a paused or auto-disabled endpoint
await client.webhooks.test(webhookId) // send a signed webhook.test event
await client.webhooks.getSecret(webhookId) // { secret }
await client.webhooks.rotateSecret(webhookId) // new secret, effective immediately
await client.webhooks.delete(webhookId)
```

### Redeliver events

After your endpoint was down, send the events it missed again. A redelivery keeps its
`webhook-id`, so a handler that deduplicates on it processes each event once. Needs a live
full-access key, and the endpoint must be enabled.

```ts
await client.webhooks.redeliver(webhookId, deliveryId) // one failed or delivered delivery

// every failed delivery since a time, 1,000 per call
let remaining = 0
do {
  const { data } = await client.webhooks.redeliverFailed(webhookId, {
    since: new Date(Date.now() - 24 * 60 * 60 * 1000),
  })
  remaining = data?.remaining ?? 0
} while (remaining > 0)
```

Each redelivery is attempted once. One that fails again is marked `failed` and is picked up by
the next call, so stop looping once your endpoint stops accepting them.

---

## Broadcasts

Send a single email to every contact in an audience.

### Create a broadcast

```ts
const { data } = await client.broadcasts.create({
  name: 'May newsletter',
  audienceId: '550e8400-e29b-41d4-a716-446655440000',
  from: 'Sivert <hello@yourdomain.com>',
  replyTo: 'support@yourdomain.com',
  subject: 'May update',
  html: '<p>Hi {{first_name}}, your monthly update is here...</p>',
})
```

You can also pass a React Email component via `react`, a saved template via `templateId`, or plain HTML. With `react`, the SDK renders to HTML locally before submitting:

```tsx
import { MayNewsletter } from './emails/may-newsletter'

await client.broadcasts.create({
  name: 'May newsletter',
  audienceId: '550e8400-e29b-41d4-a716-446655440000',
  from: 'Sivert <hello@yourdomain.com>',
  subject: 'May update',
  react: <MayNewsletter />,
})
```

`{{first_name}}`, `{{last_name}}`, `{{full_name}}`, and `{{email}}` are automatically available per recipient. Custom variables can be defined on the broadcast and are merged with per-recipient data.

#### Unsubscribe handling

Broadcasts — and any single-recipient send whose recipient is a known audience contact — automatically include RFC 8058 one-click unsubscribe headers (`List-Unsubscribe` + `List-Unsubscribe-Post: List-Unsubscribe=One-Click`), so you satisfy Gmail/Yahoo bulk-sender requirements without any extra work. (Sends to multiple recipients at once omit the header, since a single unsubscribe link can't be attributed to one recipient.) Broadcasts additionally render a visible unsubscribe footer, in English, in the email body. To word it yourself or write it in another language, include a visible link such as `<a href="{{unsubscribe_url}}">Se désabonner</a>` in the HTML, and it replaces the footer. An unsubscribe is recorded against the contact (`unsubscribedAt`) and excludes them from future broadcasts; transactional sends to that address still go through. You don't need to set these headers yourself.

### Send a broadcast

```ts
await client.broadcasts.send(broadcastId)
```

Calling `send` on a **paused** broadcast resumes it — sending continues from where it stopped, skipping recipients already sent. A broadcast pauses if it hits your monthly or daily send limit, the sender domain becomes unverified, or platform-wide sending is paused.

### Schedule a broadcast

Choose this call **instead of** the immediate send above. Use a future UTC
time within 30 days. A past time can start delivery immediately.

```ts
await client.broadcasts.send(broadcastId, {
  scheduledAt: new Date(Date.now() + 3_600_000).toISOString(),
})
```

### Cancel a broadcast

```ts
await client.broadcasts.cancel(broadcastId)
```

### List, get, update, delete

```ts
await client.broadcasts.list()
await client.broadcasts.get(broadcastId) // includes delivery stats
await client.broadcasts.update(broadcastId, { subject: 'Updated subject' })
await client.broadcasts.delete(broadcastId)
```

---

## Retries

Failed requests are retried up to twice by default. A `429 RATE_LIMITED` is retried after
the `Retry-After` the API sends; a network failure or `5xx` is retried with backoff on reads
and on sends (which carry an idempotency key). Other writes, `DAILY_LIMIT_EXCEEDED`,
`MONTHLY_LIMIT_EXCEEDED`, and a `Retry-After` over 60 seconds come straight back to you.

```ts
const client = new Eusend('eu_live_...', { maxRetries: 5 }) // 0 turns retries off
```

## Error handling

Every method returns `{ data, error, headers }`. On success `error` is `null`; on failure `data` is `null`.

```ts
const { data, error } = await client.emails.send({ ... })

if (error) {
  console.error(error.name)       // 'MONTHLY_LIMIT_EXCEEDED'
  console.error(error.message)    // 'Monthly send limit exceeded'
  console.error(error.statusCode) // 429
} else {
  console.log(data.id)
}
```

#### Error codes

| Code                     | Status | Description                                                                                            |
| ------------------------ | ------ | ------------------------------------------------------------------------------------------------------ |
| `UNAUTHORIZED`           | 401    | Invalid or missing API key                                                                             |
| `FORBIDDEN`              | 403    | Action not allowed on your plan                                                                        |
| `NOT_FOUND`              | 404    | Resource not found                                                                                     |
| `VALIDATION_ERROR`       | 400    | Invalid request body                                                                                   |
| `BAD_REQUEST`            | 400    | Malformed request                                                                                      |
| `CONFLICT`               | 409    | Resource already exists                                                                                |
| `RATE_LIMITED`           | 429    | Too many requests                                                                                      |
| `MONTHLY_LIMIT_EXCEEDED` | 429    | Monthly send quota reached                                                                             |
| `DAILY_LIMIT_EXCEEDED`   | 429    | Daily recipient ceiling reached — to, cc and bcc all count (resets midnight UTC)                       |
| `PLAN_LIMIT_EXCEEDED`    | 403    | Feature not available on your plan                                                                     |
| `DOMAIN_NOT_VERIFIED`    | 403/409 | Sender or recipient restriction (403), or unverified inbound domain (409)                              |
| `SENDING_SUSPENDED`      | 403    | Sending is suspended for this account — contact support                                                |
| `BROADCAST_HELD`         | 403    | The broadcast is waiting for a review, or the account is under review                                  |
| `ALL_SUPPRESSED`         | 422    | All recipients are on the suppression list                                                             |
| `SERVICE_PAUSED`         | 503    | Sending is temporarily paused platform-wide                                                            |
| `INTERNAL_ERROR`         | 500    | Server error                                                                                           |
| `application_error`      | `null` | Client, network or response parsing failure. The send may have succeeded. Retry with the original key. |

---

## TypeScript

The SDK is written in TypeScript and ships with full type definitions. All request options, response shapes, and error codes are typed.

```ts
import type {
  SendEmailOptions,
  Email,
  EmailStatus,
  EusendError,
  EusendResponse,
} from '@eusend_dev/sdk'
```

---

## Requirements

- Node.js 18 or later (uses the native `fetch` API)
- An Eusend account and API key — [eusend.dev](https://eusend.dev)
