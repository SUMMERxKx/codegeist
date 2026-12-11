export type ErrorCode =
  | 'NOT_ALLOWED'
  | 'NOT_VISIBLE'
  | 'RATE_LIMITED'
  | 'PRODUCT_NOT_CONNECTED'
  | 'PRODUCT_UNAVAILABLE'
  | 'SCHEMA_NOT_READY'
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

export const errorCodeOf = (error: unknown): ErrorCode =>
  error instanceof AppError ? error.code : 'UNKNOWN'
