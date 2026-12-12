import type { Handover, HandoverStatus } from '../../platform/db/handovers-port'
import { AppError } from '../../shared/errors'

export const isBeingPrepared = (status: HandoverStatus): boolean =>
  status === 'preparing' || status === 'sent_back'

export const mustBePreparing = ({ status }: Handover): void => {
  if (status === 'waiting') throw new AppError('LOCKED')
  if (!isBeingPrepared(status)) throw new AppError('INVALID_INPUT')
}
