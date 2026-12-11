import { restartSteps } from '../../platform/steps/restart-steps'
import { AppError } from '../../shared/errors'
import type { Caller } from '../../shared/pipeline'
import type { HandoverRef } from '../handover/handover-ref'
import type { ApplyPorts } from '../apply/apply-ports'
import { logAction } from '../apply/log-action'
import { previewStepKey } from '../apply/preview-cursor'
import { suggestStepKey } from '../suggest/suggest-cursor'

export type SubmitAnswer = { submitted: boolean }

export const submitPlan = async (
  ports: ApplyPorts,
  caller: Caller,
  { handoverId }: HandoverRef,
): Promise<SubmitAnswer> => {
  const handover = await ports.handovers.get(handoverId)
  if (!handover) throw new AppError('NOT_VISIBLE')
  const suggested = await ports.steps.read(suggestStepKey(handoverId))
  if (handover.status !== 'preparing' || suggested?.done !== true) {
    throw new AppError('INVALID_INPUT')
  }
  const submitted = await restartSteps(ports, [previewStepKey(handoverId)], async () => {
    if (!(await ports.handovers.move(handoverId, 'preparing', 'waiting'))) {
      throw new AppError('INVALID_INPUT')
    }
  })
  if (submitted) await logAction(ports, handoverId, caller.accountId, 'submit')
  return { submitted }
}
