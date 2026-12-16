import { holdPlan } from '../../platform/steps/hold-plan'
import type { ItemType, Refusal } from '../../platform/db/items-port'
import { AppError } from '../../shared/errors'
import type { Caller } from '../../shared/pipeline'
import { isAccountId } from '../handover/account-id'
import { handoverFor } from '../handover/handover-for'
import { readHandoverRef, type HandoverRef } from '../handover/handover-ref'
import type { ApplyPorts } from '../apply/apply-ports'
import { logAction } from '../apply/log-action'
import { personRefusal } from '../suggest/successor-checks'
import { takesSuccessor } from '../suggest/takes-successor'
import { mustBePreparing } from '../handover/being-prepared'
import { successorChecksFor } from './successor-checks-for'

export type DefaultChoice = HandoverRef & { accountId: string; onlyUnchosen: boolean }

export type DefaultAnswer = { saved: true; chosen: number } | { saved: false; refusal: Refusal }

const successorKinds = (Object.keys(takesSuccessor) as ItemType[]).filter(
  (itemType) => takesSuccessor[itemType],
)

export const readDefaultChoice = (payload: unknown): DefaultChoice => {
  const { accountId, onlyUnchosen } = (payload ?? {}) as Record<string, unknown>
  if (!isAccountId(accountId) || (onlyUnchosen !== 'true' && onlyUnchosen !== 'false')) {
    throw new AppError('INVALID_INPUT')
  }
  return { ...readHandoverRef(payload), accountId, onlyUnchosen: onlyUnchosen === 'true' }
}

export const setDefaultSuccessor = async (
  ports: ApplyPorts,
  caller: Caller,
  { handoverId, accountId, onlyUnchosen }: DefaultChoice,
): Promise<DefaultAnswer> =>
  holdPlan(ports, handoverId, async (plan) => {
    const handover = await handoverFor(ports.handovers, caller, handoverId)
    mustBePreparing(handover)
    const refusal = await personRefusal(successorChecksFor(ports, handover), accountId)
    if (refusal !== null) return { saved: false, refusal }
    return plan.change(async () => {
      await ports.handovers.setDefaultSuccessor(handoverId, accountId)
      const chosen = await ports.items.chooseForAll(
        handoverId,
        accountId,
        successorKinds,
        onlyUnchosen,
        caller.role,
      )
      await logAction(ports, handoverId, caller.accountId, 'default', accountId)
      return { saved: true, chosen }
    })
  })
