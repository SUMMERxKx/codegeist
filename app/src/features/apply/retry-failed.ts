import { restartSteps } from '../../platform/steps/restart-steps'
import { AppError } from '../../shared/errors'
import type { Caller } from '../../shared/pipeline'
import type { HandoverRef } from '../handover/handover-ref'
import { applyStepKey } from './apply-cursor'
import type { ApplyPorts } from './apply-ports'
import { logAction } from './log-action'

export type RetryAnswer = { retried: number }

export const retryFailed = async (
  ports: ApplyPorts,
  caller: Caller,
  { handoverId }: HandoverRef,
): Promise<RetryAnswer> => {
  const handover = await ports.handovers.get(handoverId)
  if (!handover) throw new AppError('NOT_VISIBLE')
  if (handover.status !== 'done') throw new AppError('INVALID_INPUT')
  let retried = 0
  const restarted = await restartSteps(ports, [applyStepKey(handoverId)], async () => {
    retried = await ports.items.retryFailed(handoverId)
    if (retried > 0) await ports.handovers.move(handoverId, 'done', 'applying')
  })
  if (restarted && retried > 0) await logAction(ports, handoverId, caller.accountId, 'retry')
  return { retried: restarted ? retried : 0 }
}
