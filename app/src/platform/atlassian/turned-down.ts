import { AppError, type ErrorCode } from '../../shared/errors'

const answersThatChangeNothing: ReadonlySet<ErrorCode> = new Set([
  'NOT_ALLOWED',
  'NOT_VISIBLE',
  'REFUSED',
  'CONFLICT',
  'RATE_LIMITED',
  'PRODUCT_NOT_CONNECTED',
])

// The product answered, and the answer means it did nothing. A server error, a lost answer or a
// timeout is not here: the product may have done what it was asked before the answer went missing.
export const turnedDown = (error: unknown): error is AppError =>
  error instanceof AppError && answersThatChangeNothing.has(error.code)
