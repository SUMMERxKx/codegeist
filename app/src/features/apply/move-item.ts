import type { ChosenItem, Outcome, StoredItem } from '../../platform/db/items-port'
import { AppError } from '../../shared/errors'
import { refusalFor } from '../suggest/successor-checks'
import type { ApplyContext } from './apply-context'
import { decide } from './decide'
import { failureOutcome } from './failure-outcome'
import type { Mover } from './movers'
import { recordOutcome } from './record-outcome'

const isConflict = (error: unknown) => error instanceof AppError && error.code === 'CONFLICT'

const verified = async (
  { ports }: ApplyContext,
  mover: Mover,
  item: StoredItem,
  successor: string,
  previousOwner: string | null,
): Promise<Outcome> => {
  try {
    const after = await mover(ports, item)
    return after.owner === successor
      ? { status: 'applied', reason: null, previousOwner }
      : { status: 'failed', reason: 'UNKNOWN', previousOwner }
  } catch (error) {
    return failureOutcome(error, previousOwner)
  }
}

// Confluence answers 409 when the page changed between the read and the write, so the page is
// read again and written once more. A second clash leaves it to be tried again later.
const attempt = async (
  context: ApplyContext,
  mover: Mover,
  item: StoredItem,
  successor: string,
  tries: number,
): Promise<Outcome> => {
  const { ports, handover } = context
  let live
  try {
    live = await mover(ports, item)
  } catch (error) {
    return failureOutcome(error, null)
  }
  const decision = decide(live, handover.leaverAccountId, successor)
  if (decision === 'already_moved') return { status: 'applied', reason: null, previousOwner: null }
  if (decision !== 'move') return { status: decision, reason: null, previousOwner: live.owner }
  try {
    await live.move(successor)
  } catch (error) {
    if (tries > 1 && isConflict(error)) return attempt(context, mover, item, successor, tries - 1)
    return failureOutcome(error, live.owner)
  }
  return verified(context, mover, item, successor, live.owner)
}

export const moveItem = async (
  context: ApplyContext,
  mover: Mover,
  item: ChosenItem,
): Promise<void> => {
  const refused = await refusalFor(context.checks, item, item.successor)
  const outcome: Outcome =
    refused === null
      ? await attempt(context, mover, item, item.successor, 2)
      : { status: 'failed', reason: refused, previousOwner: null }
  await recordOutcome(context.ports, context.by, item, outcome)
}
