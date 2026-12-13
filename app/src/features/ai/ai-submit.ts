import type { Caller } from '../../shared/pipeline'
import type { ApplyPorts } from '../apply/apply-ports'
import { submitPlan } from '../review/submit-plan'
import { aiLabel, preparedAiHandover, readAiHandover, type AiHandoverRef } from './ai-handover'
import { readReason } from './ai-input'

export type AiSubmit = AiHandoverRef & { reason: string }

export type AiSubmitAnswer = { handover: string; submitted: boolean; next: string }

export const approvalNext =
  'A Jira admin now reviews the plan on the Handover page, sees each change made through AI with its reason, and approves it or sends it back. AI cannot approve or apply.'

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
  const { submitted } = await submitPlan(ports, caller, { handoverId: handover.id })
  return { handover: aiLabel(handover.number), submitted, next: approvalNext }
}
