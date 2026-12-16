export type ErrorCode =
  | 'NOT_ALLOWED'
  | 'INVALID_INPUT'
  | 'NOT_VISIBLE'
  | 'REFUSED'
  | 'RATE_LIMITED'
  | 'CONFLICT'
  | 'PRODUCT_NOT_CONNECTED'
  | 'PRODUCT_UNAVAILABLE'
  | 'SCHEMA_NOT_READY'
  | 'NO_PAGE_SPACE'
  | 'LOCKED'
  | 'OWN_HANDOVER'
  | 'OTHER_PREPARER'
  | 'AI_WRITES_OFF'
  | 'BULK_UNCONFIRMED'
  | 'UNKNOWN'

export class AppError extends Error {
  readonly code: ErrorCode
  readonly retryAfterSeconds: number | undefined

  constructor(code: ErrorCode, retryAfterSeconds?: number) {
    super(code)
    this.name = 'AppError'
    this.code = code
    this.retryAfterSeconds = retryAfterSeconds
  }
}
