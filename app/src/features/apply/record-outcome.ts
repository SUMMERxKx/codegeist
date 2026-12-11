import type { Outcome } from '../../platform/db/items-port'
import type { ApplyPorts } from './apply-ports'

export type AppliedBy = { handoverId: string; actor: string }

export type Moved = { id: string; successor: string }

export const recordOutcome = async (
  { items, actionLog }: Pick<ApplyPorts, 'items' | 'actionLog'>,
  { handoverId, actor }: AppliedBy,
  { id, successor }: Moved,
  outcome: Outcome,
): Promise<void> => {
  await items.record(handoverId, id, outcome)
  await actionLog.add({
    handoverId,
    itemId: id,
    actor,
    action: 'move',
    result: outcome.status,
    from: outcome.previousOwner,
    to: successor,
    detail: outcome.reason,
  })
}
