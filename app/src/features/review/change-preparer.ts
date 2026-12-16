import { holdPlan } from '../../platform/steps/hold-plan'
import type { HandoverStatus } from '../../platform/db/handovers-port'
import { holdSteps } from '../../platform/steps/hold-steps'
import { AppError } from '../../shared/errors'
import type { Caller } from '../../shared/pipeline'
import { isAccountId } from '../handover/account-id'
import { readHandoverRef, type HandoverRef } from '../handover/handover-ref'
import type { ApplyPorts } from '../apply/apply-ports'
import { previewStepKey } from '../apply/preview-cursor'
import { scanStepKey } from '../scan/scan-cursor'
import { suggestStepKey } from '../suggest/suggest-cursor'

export type PreparerChoice = HandoverRef & { accountId: string }

export type PreparerAnswer = { changed: boolean }

const changeable: readonly HandoverStatus[] = ['scanning', 'preparing', 'sent_back', 'waiting']

export const readPreparerChoice = (payload: unknown): PreparerChoice => {
  const { accountId } = (payload ?? {}) as Record<string, unknown>
  if (!isAccountId(accountId)) throw new AppError('INVALID_INPUT')
  return { ...readHandoverRef(payload), accountId }
}

// What the old preparer found becomes admin found, so the new preparer sees only what their
// own scan finds. The steps' leases make sure no slice is saving items as the old preparer.
export const changePreparer = async (
  ports: ApplyPorts,
  caller: Caller,
  { handoverId, accountId }: PreparerChoice,
): Promise<PreparerAnswer> =>
  holdPlan(ports, handoverId, async (plan) => {
    const handover = await ports.handovers.get(handoverId)
    if (!handover) throw new AppError('NOT_VISIBLE')
    if (!changeable.includes(handover.status)) throw new AppError('INVALID_INPUT')
    if (accountId === handover.leaverAccountId) throw new AppError('OWN_HANDOVER')
    if (accountId === handover.preparedBy) return { changed: true }
    const person = await ports.jira.getUser(accountId)
    if (person.accountType !== 'atlassian' || !person.active) throw new AppError('INVALID_INPUT')
    const keys = [scanStepKey(handoverId), suggestStepKey(handoverId), previewStepKey(handoverId)]
    const changed = await holdSteps(ports, keys, async () => {
      if (!(await ports.handovers.setPreparer(handoverId, handover.status, accountId))) {
        throw new AppError('CONFLICT')
      }
      await plan.change(() => ports.items.forgetPreparerFinds(handoverId))
    })
    if (changed) {
      await ports.actionLog.add({
        handoverId,
        itemId: null,
        actor: caller.accountId,
        action: 'change_preparer',
        result: 'ok',
        from: handover.preparedBy,
        to: accountId,
        detail: null,
      })
    }
    return { changed }
  })
