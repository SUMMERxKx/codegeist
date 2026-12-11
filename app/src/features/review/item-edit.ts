import { AppError } from '../../shared/errors'
import { isAccountId } from '../handover/account-id'
import { readHandoverRef, type HandoverRef } from '../handover/handover-ref'

export type Edit =
  | { field: 'successor'; accountId: string | null }
  | { field: 'included'; included: boolean }
  | { field: 'note'; note: string | null }

export type ItemEdit = HandoverRef & { itemId: string; edit: Edit }

export const longestNote = 1000

const itemIdPattern = /^[1-9]\d{0,18}$/

const readEdit = (field: unknown, value: unknown): Edit => {
  if (typeof value !== 'string') throw new AppError('INVALID_INPUT')
  if (field === 'successor' && (value === '' || isAccountId(value))) {
    return { field, accountId: value === '' ? null : value }
  }
  if (field === 'included' && (value === 'true' || value === 'false')) {
    return { field, included: value === 'true' }
  }
  if (field === 'note' && value.length <= longestNote) {
    const note = value.trim()
    return { field, note: note === '' ? null : note }
  }
  throw new AppError('INVALID_INPUT')
}

export const readItemEdit = (payload: unknown): ItemEdit => {
  const { itemId, field, value } = (payload ?? {}) as Record<string, unknown>
  if (typeof itemId !== 'string' || !itemIdPattern.test(itemId)) throw new AppError('INVALID_INPUT')
  return { ...readHandoverRef(payload), itemId, edit: readEdit(field, value) }
}
