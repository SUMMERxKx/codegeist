import type { Handover, HandoversPort, HandoverStatus } from '../../platform/db/handovers-port'
import { AppError } from '../../shared/errors'
import type { Caller } from '../../shared/pipeline'
import { handoverFor } from '../handover/handover-for'

const beingPrepared: readonly HandoverStatus[] = ['scanning', 'preparing', 'sent_back']

export const stillPrepared = async (
  handovers: Pick<HandoversPort, 'get'>,
  caller: Caller,
  handoverId: string,
): Promise<Handover> => {
  const handover = await handoverFor(handovers, caller, handoverId)
  if (handover.status === 'waiting') throw new AppError('LOCKED')
  if (!beingPrepared.includes(handover.status)) throw new AppError('INVALID_INPUT')
  return handover
}
