import { AppError } from '../../shared/errors'
import { readHandoverRef, type HandoverRef } from '../handover/handover-ref'

export type MarkedRef = HandoverRef & { mark: string }

// Every change to a plan moves its revision on, so the revision marks the plan the admin saw.
export const planMark = (revision: number): string => String(revision)

export const readMarkedRef = (payload: unknown): MarkedRef => {
  const mark = (payload as { mark?: unknown } | null | undefined)?.mark
  if (typeof mark !== 'string' || !/^\d{1,9}$/.test(mark)) throw new AppError('INVALID_INPUT')
  return { ...readHandoverRef(payload), mark }
}
