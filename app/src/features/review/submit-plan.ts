import { holdPlan } from '../../platform/steps/hold-plan'
import { restartSteps } from '../../platform/steps/restart-steps'
import { AppError } from '../../shared/errors'
import type { Caller } from '../../shared/pipeline'
import { handoverFor } from '../handover/handover-for'
import type { HandoverRef } from '../handover/handover-ref'
import type { ApplyPorts } from '../apply/apply-ports'
import { logAction } from '../apply/log-action'
import { previewStepKey } from '../apply/preview-cursor'
import { suggestStepKey } from '../suggest/suggest-cursor'
import { mustBePreparing } from '../handover/being-prepared'

export type SubmitAnswer = { submitted: boolean }

export const submitPlan = async (
  ports: ApplyPorts,
  caller: Caller,
  { handoverId }: HandoverRef,
): Promise<SubmitAnswer> =>
  holdPlan(ports, handoverId, async () => {
    const handover = await handoverFor(ports.handovers, caller, handoverId)
    mustBePreparing(handover)
    const suggested = await ports.steps.read(suggestStepKey(handoverId))
    if (suggested?.done !== true) throw new AppError('INVALID_INPUT')
    const submitted = await restartSteps(ports, [previewStepKey(handoverId)], async () => {
      if (!(await ports.handovers.move(handoverId, handover.status, 'waiting'))) {
        throw new AppError('INVALID_INPUT')
      }
    })
    if (submitted) await logAction(ports, handoverId, caller.accountId, 'submit')
    return { submitted }
  })
