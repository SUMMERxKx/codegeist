import { restartSteps } from '../../platform/steps/restart-steps'
import { AppError } from '../../shared/errors'
import type { Caller } from '../../shared/pipeline'
import type { HandoverRef } from '../handover/handover-ref'
import type { ApplyPorts } from '../apply/apply-ports'
import { logAction } from '../apply/log-action'
import { previewStepKey } from '../apply/preview-cursor'

export type SendBackAnswer = { sentBack: boolean }

export const sendBack = async (
  ports: ApplyPorts,
  caller: Caller,
  { handoverId }: HandoverRef,
): Promise<SendBackAnswer> => {
  const handover = await ports.handovers.get(handoverId)
  if (!handover) throw new AppError('NOT_VISIBLE')
  if (handover.status !== 'waiting') throw new AppError('INVALID_INPUT')
  const sentBack = await restartSteps(ports, [previewStepKey(handoverId)], async () => {
    if (!(await ports.handovers.move(handoverId, 'waiting', 'preparing'))) {
      throw new AppError('INVALID_INPUT')
    }
  })
  if (sentBack) await logAction(ports, handoverId, caller.accountId, 'send_back')
  return { sentBack }
}
