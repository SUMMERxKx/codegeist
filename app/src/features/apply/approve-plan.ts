import { holdPlan, isSettled } from '../../platform/steps/hold-plan'
import { restartSteps } from '../../platform/steps/restart-steps'
import { AppError } from '../../shared/errors'
import type { Caller } from '../../shared/pipeline'
import { blockers, countStates } from '../handover/item-state'
import { applyStepKey } from './apply-cursor'
import type { ApplyPorts } from './apply-ports'
import { logAction } from './log-action'
import { planMark, type MarkedRef } from './plan-mark'
import { previewStepKey, readPreviewCursor } from './preview-cursor'

export type ApproveAnswer = { approved: boolean }

// The sweep must be this admin's own, so what they approve is what they can see and move.
export const approvePlan = async (
  ports: ApplyPorts,
  caller: Caller,
  { handoverId, mark }: MarkedRef,
): Promise<ApproveAnswer> =>
  holdPlan(ports, handoverId, async ({ revision }) => {
    const handover = await ports.handovers.get(handoverId)
    if (!handover) throw new AppError('NOT_VISIBLE')
    if (handover.status !== 'waiting') throw new AppError('INVALID_INPUT')
    const preview = await ports.steps.read(previewStepKey(handoverId))
    if (preview?.done !== true || readPreviewCursor(preview.cursor)?.by !== caller.accountId) {
      throw new AppError('INVALID_INPUT')
    }
    if (!isSettled(revision) || planMark(revision) !== mark) throw new AppError('CONFLICT')
    if (blockers(countStates(await ports.items.tally(handoverId, 'admin'))) > 0) {
      throw new AppError('INVALID_INPUT')
    }
    const approved = await restartSteps(ports, [applyStepKey(handoverId)], async () => {
      if (!(await ports.handovers.move(handoverId, 'waiting', 'applying'))) {
        throw new AppError('INVALID_INPUT')
      }
    })
    if (approved) await logAction(ports, handoverId, caller.accountId, 'approve')
    return { approved }
  })
