import { holdPlan } from '../../platform/steps/hold-plan'
import { restartSteps } from '../../platform/steps/restart-steps'
import { AppError } from '../../shared/errors'
import type { Caller } from '../../shared/pipeline'
import { readHandoverRef, type HandoverRef } from '../handover/handover-ref'
import type { ApplyPorts } from '../apply/apply-ports'
import { previewStepKey } from '../apply/preview-cursor'

export type SendBack = HandoverRef & { note: string | null }

export type SendBackAnswer = { sentBack: boolean }

export const longestSendBackNote = 500

export const readSendBack = (payload: unknown): SendBack => {
  const { note } = (payload ?? {}) as Record<string, unknown>
  if (note !== undefined && (typeof note !== 'string' || note.length > longestSendBackNote)) {
    throw new AppError('INVALID_INPUT')
  }
  const trimmed = note?.trim() ?? ''
  return { ...readHandoverRef(payload), note: trimmed === '' ? null : trimmed }
}

export const sendBack = async (
  ports: ApplyPorts,
  caller: Caller,
  { handoverId, note }: SendBack,
): Promise<SendBackAnswer> =>
  holdPlan(ports, handoverId, async () => {
    const handover = await ports.handovers.get(handoverId)
    if (!handover) throw new AppError('NOT_VISIBLE')
    if (handover.status !== 'waiting') throw new AppError('INVALID_INPUT')
    const sentBack = await restartSteps(ports, [previewStepKey(handoverId)], async () => {
      if (!(await ports.handovers.move(handoverId, 'waiting', 'sent_back'))) {
        throw new AppError('INVALID_INPUT')
      }
    })
    if (sentBack) {
      await ports.actionLog.add({
        handoverId,
        itemId: null,
        actor: caller.accountId,
        action: 'send_back',
        result: 'ok',
        from: null,
        to: null,
        detail: note,
      })
    }
    return { sentBack }
  })
