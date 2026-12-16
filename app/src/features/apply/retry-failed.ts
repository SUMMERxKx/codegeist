import { holdPlan } from '../../platform/steps/hold-plan'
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
): Promise<RetryAnswer> =>
  holdPlan(ports, handoverId, async (plan) => {
    const handover = await ports.handovers.get(handoverId)
    if (!handover) throw new AppError('NOT_VISIBLE')
    if (handover.status !== 'done') throw new AppError('INVALID_INPUT')
    const tally = await ports.items.tally(handoverId, 'admin')
    if (!tally.some(({ status }) => status === 'failed')) return { retried: 0 }
    let retried = 0
    // Reopened first: a retry that stops half way leaves a handover that can finish and be
    // retried again, never rows waiting in a finished one.
    const restarted = await restartSteps(ports, [applyStepKey(handoverId)], async () => {
      await ports.handovers.move(handoverId, 'done', 'applying')
      retried = await plan.change(() => ports.items.retryFailed(handoverId))
    })
    if (restarted && retried > 0) await logAction(ports, handoverId, caller.accountId, 'retry')
    return { retried: restarted ? retried : 0 }
  })
