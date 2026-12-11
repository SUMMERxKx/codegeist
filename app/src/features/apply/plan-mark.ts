import { AppError } from '../../shared/errors'
import { readHandoverRef, type HandoverRef } from '../handover/handover-ref'

export type MarkedRef = HandoverRef & { mark: string }

// Every change to a plan writes a log row, so the row count marks the plan the admin saw.
export const planMark = (logged: number): string => String(logged)

export const readMarkedRef = (payload: unknown): MarkedRef => {
  const mark = (payload as { mark?: unknown } | null | undefined)?.mark
  if (typeof mark !== 'string' || !/^\d{1,9}$/.test(mark)) throw new AppError('INVALID_INPUT')
  return { ...readHandoverRef(payload), mark }
}
