import type { Caller } from '../../shared/pipeline'
import type { ApplyPorts } from '../apply/apply-ports'
import { readHandoverRef, type HandoverRef } from '../handover/handover-ref'
import { submitPlan } from '../review/submit-plan'
import { readReason } from './ai-input'
import { stillPrepared } from './still-prepared'

export type AiSubmit = HandoverRef & { reason: string }

export type AiSubmitAnswer = { submitted: boolean; next: string }

export const approvalNext =
  'A Jira admin now reviews the plan on the Handover page, sees each change made through AI with its reason, and approves it or sends it back. AI cannot approve or apply.'

export const readAiSubmit = (payload: unknown): AiSubmit => ({
  ...readHandoverRef(payload),
  reason: readReason(payload),
})

export const aiSubmit = async (
  ports: ApplyPorts,
  caller: Caller,
  ref: AiSubmit,
): Promise<AiSubmitAnswer> => {
  await stillPrepared(ports.handovers, caller, ref.handoverId)
  const { submitted } = await submitPlan(ports, caller, ref)
  return { submitted, next: approvalNext }
}
