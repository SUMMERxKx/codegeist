import type { ItemStatus, Outcome } from '../../platform/db/items-port'
import { AppError, type ErrorCode } from '../../shared/errors'

const pausing: readonly ErrorCode[] = ['RATE_LIMITED', 'PRODUCT_UNAVAILABLE']

const skippedAs: Partial<Record<ErrorCode, ItemStatus>> = {
  NOT_VISIBLE: 'not_visible',
  PRODUCT_NOT_CONNECTED: 'not_visible',
  NOT_ALLOWED: 'not_allowed',
}

export const pauses = (error: unknown): boolean =>
  !(error instanceof AppError) || pausing.includes(error.code)

// A 404 never means the item is gone: it may only be hidden from this admin, so it stays a
// row to do by hand. Limits and outages stop the slice instead, so the item is tried again.
export const skipFor = (error: unknown): ItemStatus | undefined =>
  error instanceof AppError ? skippedAs[error.code] : undefined

export const failureOutcome = (error: unknown, previousOwner: string | null): Outcome => {
  if (pauses(error)) throw error
  const code = (error as AppError).code
  const skipped = skippedAs[code]
  return skipped === undefined
    ? { status: 'failed', reason: code, previousOwner }
    : { status: skipped, reason: code, previousOwner }
}
