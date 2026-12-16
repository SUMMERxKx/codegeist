import { holdPlan } from '../../platform/steps/hold-plan'
import { restartSteps } from '../../platform/steps/restart-steps'
import { AppError } from '../../shared/errors'
import type { HandoverRef } from '../handover/handover-ref'
import type { ApplyPorts } from './apply-ports'
import { previewStepKey } from './preview-cursor'

export type CheckAgainAnswer = { restarted: boolean }

export const checkAgain = async (
  ports: ApplyPorts,
  { handoverId }: HandoverRef,
): Promise<CheckAgainAnswer> =>
  holdPlan(ports, handoverId, async () => {
    const handover = await ports.handovers.get(handoverId)
    if (!handover) throw new AppError('NOT_VISIBLE')
    if (handover.status !== 'waiting') throw new AppError('INVALID_INPUT')
    return { restarted: await restartSteps(ports, [previewStepKey(handoverId)], async () => {}) }
  })
