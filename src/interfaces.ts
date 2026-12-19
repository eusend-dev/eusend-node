export type EusendErrorCode =
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'VALIDATION_ERROR'
  | 'RATE_LIMITED'
  | 'MONTHLY_LIMIT_EXCEEDED'
  | 'DAILY_LIMIT_EXCEEDED'
  | 'ALL_SUPPRESSED'
  | 'RECIPIENT_DOMAIN_UNDELIVERABLE'
  | 'DOMAIN_NOT_VERIFIED'
  | 'SENDING_SUSPENDED'
  | 'ACCOUNT_RESTRICTED'
  | 'WORKSPACE_INACTIVE'
  | 'SENDER_NOT_PERMITTED'
  | 'SERVICE_PAUSED'
  | 'LIST_SEND_HELD'
  | 'BROADCAST_HELD'
  | 'ATTACHMENT_STORAGE_ERROR'
  | 'INTERNAL_ERROR'
  | 'CONFLICT'
  | 'PLAN_LIMIT_EXCEEDED'
  | 'BAD_REQUEST'
  | 'PAYLOAD_TOO_LARGE'
  // SDK-only client, network or response parsing failure. A send may have succeeded.
  | 'application_error'

export interface EusendError {
  message: string
  statusCode: number | null
  name: EusendErrorCode
}

export type EusendResponse<T> =
  | { data: T; error: null; headers: Record<string, string> }
  | { data: null; error: EusendError; headers: Record<string, string> | null }
