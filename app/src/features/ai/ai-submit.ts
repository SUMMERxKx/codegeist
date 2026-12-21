import type { Caller } from '../../shared/pipeline'
import type { ApplyPorts } from '../apply/apply-ports'
import { submitPlan } from '../review/submit-plan'
import { suggestStepKey } from '../suggest/suggest-cursor'
import { aiLabel, preparedAiHandover, readAiHandover, type AiHandoverRef } from './ai-handover'
import { readReason } from './ai-input'

export type AiSubmit = AiHandoverRef & { reason: string }

export type AiSubmitAnswer = { handover: string; submitted: boolean; next: string }

export const approvalNext =
  'A Jira admin now reviews the plan on the Handover page, sees each change made through AI with its reason, and approves it or sends it back. AI cannot approve or apply.'

// From the Mac live test on development 4.11.0 (2026-12-21, D15): a plan whose suggestions were
// still running was refused as INVALID_INPUT, and the assistant could only say it could not submit.
export const notReadyNext =
  'The plan is not ready: its scan or suggestions are still running, and nothing was sent. Run handover-continue until it says the plan is ready, then submit it.'

export const readAiSubmit = (payload: unknown): AiSubmit => ({
  ...readAiHandover(payload),
  reason: readReason(payload),
})

export const aiSubmit = async (
  ports: ApplyPorts,
  caller: Caller,
  submit: AiSubmit,
): Promise<AiSubmitAnswer> => {
  const handover = await preparedAiHandover(ports.handovers, caller, submit)
  const label = aiLabel(handover.number)
  const suggested = await ports.steps.read(suggestStepKey(handover.id))
  if (handover.status === 'scanning' || suggested?.done !== true) {
    return { handover: label, submitted: false, next: notReadyNext }
  }
  const { submitted } = await submitPlan(ports, caller, { handoverId: handover.id })
  return { handover: label, submitted, next: approvalNext }
}
