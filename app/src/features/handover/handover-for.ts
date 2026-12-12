import type { Handover, HandoversPort } from '../../platform/db/handovers-port'
import { AppError } from '../../shared/errors'
import type { Caller } from '../../shared/pipeline'
import { mayWorkOn } from './may-work-on'

export const handoverFor = async (
  handovers: Pick<HandoversPort, 'get'>,
  caller: Caller,
  handoverId: string,
): Promise<Handover> => {
  const handover = await handovers.get(handoverId)
  if (!handover || !mayWorkOn(caller, handover)) throw new AppError('NOT_VISIBLE')
  return handover
}
