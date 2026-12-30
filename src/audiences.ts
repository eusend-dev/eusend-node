import { resourcePath } from './resource-path'
import type { Eusend } from './eusend'
import type { EusendResponse } from './interfaces'

export type ContactStatus = 'subscribed' | 'unsubscribed'

export interface Audience {
  id: string
  name: string
  organizationId: string
  createdAt: string
  updatedAt: string
}

export interface AudienceListItem {
  id: string
  name: string
  createdAt: string
  contactCount: number
}

export interface AudienceDetail extends AudienceListItem {
  updatedAt: string
}

export interface UpdateAudienceOptions {
  name: string
}

export interface Contact {
  id: string
  audienceId: string
  email: string
  firstName: string | null
  lastName: string | null
  /** Custom properties, available as `{{key}}` in a broadcast body. */
  properties: Record<string, string>
  status: ContactStatus
  unsubscribedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface CreateContactOptions {
  email: string
  firstName?: string
  lastName?: string
  /**
   * Custom properties, merged into the `{{variable}}` map when a broadcast renders, so
   * `{ plan: 'pro' }` makes `{{plan}}` resolve to `pro`.
   *
   * Values are strings; keys are lowercase letters, digits and underscores, starting with
   * a letter (at most 40 characters, 20 properties per contact). `email`, `name`,
   * `first_name`, `last_name`, `full_name` and `unsubscribe_url` are built in and cannot
   * be used.
   *
   * Sending this REPLACES the contact's properties. Omitting it on `createContact` clears
   * them; omitting it on `updateContact` leaves them untouched.
   */
  properties?: Record<string, string>
}

export interface UpdateContactOptions {
  firstName?: string
  lastName?: string
  unsubscribed?: boolean
  /** Replaces the contact's custom properties. Omit to leave them unchanged; pass `{}` to
   *  clear them. See {@link CreateContactOptions.properties} for the naming rules. */
  properties?: Record<string, string>
}

export interface ListContactsOptions {
  limit?: number
  cursor?: string
  search?: string
  subscribed?: boolean
}

export interface ListContactsResponse {
  data: Contact[]
  nextCursor: string | null
}

/**
 * A contact in a bulk import. Extends the single-create shape with the two fields that
 * only make sense when migrating a list in from somewhere else.
 */
export interface BatchContactOptions extends CreateContactOptions {
  /**
   * Mark the contact as opted out, so a list moved from another provider keeps its
   * unsubscribes. An import can only ever ADD an opt-out: passing `false` will not
   * re-subscribe someone who has already unsubscribed. Use `updateContact` for that,
   * one contact at a time.
   */
  unsubscribed?: boolean
  /** Original signup time (ISO 8601). Applied on insert only — an existing contact
   *  keeps the date it already has. */
  createdAt?: string
  /**
   * Unlike `createContact`, an import MERGES properties into whatever the contact already
   * has — a CSV carrying only `plan` will not drop a `company` an earlier import set. To
   * replace the whole object, use `updateContact`.
   */
  properties?: Record<string, string>
}

export interface BatchCreateContactsOptions {
  contacts: BatchContactOptions[]
}

export class Audiences {
  constructor(private readonly client: Eusend) {}

  create(name: string): Promise<EusendResponse<Audience>> {
    return this.client.post<Audience>('/audiences', { name })
  }

  async list(): Promise<EusendResponse<AudienceListItem[]>> {
    const res = await this.client.get<{ data: AudienceListItem[] }>('/audiences')
    if (res.error) return res
    return { data: res.data.data, error: null, headers: res.headers }
  }

  get(id: string): Promise<EusendResponse<AudienceDetail>> {
    return this.client.get<AudienceDetail>(resourcePath`/audiences/${id}`)
  }

  /** Rename an audience. */
  update(id: string, options: UpdateAudienceOptions): Promise<EusendResponse<Audience>> {
    return this.client.patch<Audience>(resourcePath`/audiences/${id}`, { name: options.name })
  }

  delete(id: string): Promise<EusendResponse<Record<string, never>>> {
    return this.client.delete<Record<string, never>>(resourcePath`/audiences/${id}`)
  }

  createContact(
    audienceId: string,
    options: CreateContactOptions,
  ): Promise<EusendResponse<Contact>> {
    return this.client.post<Contact>(resourcePath`/audiences/${audienceId}/contacts`, {
      email: options.email,
      first_name: options.firstName,
      last_name: options.lastName,
      properties: options.properties,
    })
  }

  async listContacts(
    audienceId: string,
    options: ListContactsOptions = {},
  ): Promise<EusendResponse<ListContactsResponse>> {
    const params = new URLSearchParams()
    if (options.limit != null) params.set('limit', String(options.limit))
    if (options.cursor) params.set('cursor', options.cursor)
    if (options.search) params.set('search', options.search)
    if (options.subscribed != null) params.set('subscribed', String(options.subscribed))
    const qs = params.toString()
    return this.client.get<ListContactsResponse>(
      resourcePath`/audiences/${audienceId}/contacts` + (qs ? `?${qs}` : ''),
    )
  }

  getContact(audienceId: string, contactId: string): Promise<EusendResponse<Contact>> {
    return this.client.get<Contact>(resourcePath`/audiences/${audienceId}/contacts/${contactId}`)
  }

  updateContact(
    audienceId: string,
    contactId: string,
    options: UpdateContactOptions,
  ): Promise<EusendResponse<Contact>> {
    return this.client.patch<Contact>(
      resourcePath`/audiences/${audienceId}/contacts/${contactId}`,
      {
        first_name: options.firstName,
        last_name: options.lastName,
        unsubscribed: options.unsubscribed,
        properties: options.properties,
      },
    )
  }

  deleteContact(
    audienceId: string,
    contactId: string,
  ): Promise<EusendResponse<Record<string, never>>> {
    return this.client.delete<Record<string, never>>(
      resourcePath`/audiences/${audienceId}/contacts/${contactId}`,
    )
  }

  /**
   * Upsert up to 1000 contacts in one call. Addresses are lowercased and
   * de-duplicated server-side; `count` is the number of rows written and
   * `duplicates` how many repeated addresses were collapsed to get there.
   */
  /**
   * Delete up to 1,000 contacts from an audience by id.
   *
   * `deleted` may be lower than the number of ids sent — an id may already be gone, or
   * may belong to another audience — so a retry after a dropped response settles at 0
   * rather than failing.
   *
   * This is not an unsubscribe. It removes them from the audience without adding them to
   * the suppression list; use `updateContact({ unsubscribed: true })` to stop mailing
   * somebody while keeping the record.
   */
  batchDeleteContacts(
    audienceId: string,
    contactIds: string[],
  ): Promise<EusendResponse<{ deleted: number }>> {
    return this.client.post<{ deleted: number }>(
      resourcePath`/audiences/${audienceId}/contacts/batch-delete`,
      { contact_ids: contactIds },
    )
  }

  batchCreateContacts(
    audienceId: string,
    options: BatchCreateContactsOptions,
  ): Promise<EusendResponse<{ count: number; duplicates: number }>> {
    return this.client.post<{ count: number; duplicates: number }>(
      resourcePath`/audiences/${audienceId}/contacts/batch`,
      {
        contacts: options.contacts.map((c) => ({
          email: c.email,
          first_name: c.firstName,
          last_name: c.lastName,
          unsubscribed: c.unsubscribed,
          created_at: c.createdAt,
          properties: c.properties,
        })),
      },
    )
  }
}
