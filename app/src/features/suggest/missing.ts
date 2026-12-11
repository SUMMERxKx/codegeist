import { AppError, type ErrorCode } from '../../shared/errors'

const missingCodes: readonly ErrorCode[] = ['NOT_VISIBLE', 'NOT_ALLOWED', 'PRODUCT_NOT_CONNECTED']

// Jira and Confluence answer 404 for "cannot see" as well as for "not there". Either way the
// source has nothing to say about this item, which is not a reason to stop suggesting.
export const orWhenMissing = async <Value>(
  read: Promise<Value>,
  missing: Value,
): Promise<Value> => {
  try {
    return await read
  } catch (error) {
    if (error instanceof AppError && missingCodes.includes(error.code)) return missing
    throw error
  }
}
