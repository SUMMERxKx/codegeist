import type { Handover, HandoversPort, HandoverStatus } from '../../platform/db/handovers-port'
import { AppError } from '../../shared/errors'
import type { Caller } from '../../shared/pipeline'
import { mayWorkOn } from '../handover/may-work-on'
import { readText } from './ai-input'

// The AI names a handover as people do, HO-1, so Rovo's confirmation card shows that and not
// the row id. Numbers are unique on a site; a row id is far longer than nine digits, so it is
// never taken for a number.
export type AiHandoverRef = { number: number }

const numberPattern = /^(?:HO-?)?([1-9]\d{0,8})$/i

export const readAiHandover = (payload: unknown): AiHandoverRef => {
  const [, digits] = numberPattern.exec(readText(payload, 'handover', 16).replace(/\s/g, '')) ?? []
  if (digits === undefined) throw new AppError('INVALID_INPUT')
  return { number: Number(digits) }
}

export const aiLabel = (number: number): string => `HO-${String(number)}`

export const findAiHandover = async (
  handovers: Pick<HandoversPort, 'byNumber'>,
  caller: Caller,
  { number }: AiHandoverRef,
): Promise<Handover> => {
  const handover = await handovers.byNumber(number)
  if (!handover || !mayWorkOn(caller, handover)) throw new AppError('NOT_VISIBLE')
  return handover
}

const beingPrepared: readonly HandoverStatus[] = ['scanning', 'preparing', 'sent_back']

// The fourth check on every AI write: the caller's own handover, still being prepared.
export const preparedAiHandover = async (
  handovers: Pick<HandoversPort, 'byNumber'>,
  caller: Caller,
  ref: AiHandoverRef,
): Promise<Handover> => {
  const handover = await findAiHandover(handovers, caller, ref)
  if (handover.status === 'waiting') throw new AppError('LOCKED')
  if (!beingPrepared.includes(handover.status)) throw new AppError('INVALID_INPUT')
  return handover
}
