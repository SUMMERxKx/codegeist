import { assigneeBatch } from '../../platform/atlassian/jira/jira-adapter'
import type { ChosenItem, Outcome } from '../../platform/db/items-port'
import { refusalFor } from '../suggest/successor-checks'
import type { ApplyContext } from './apply-context'
import type { ApplyCursor, BulkRun } from './apply-cursor'
import { decide } from './decide'
import { failureOutcome } from './failure-outcome'
import { recordOutcome } from './record-outcome'

export type Advanced = { cursor: ApplyCursor; waiting: boolean }

const record = (context: ApplyContext, item: { id: string }, successor: string, outcome: Outcome) =>
  recordOutcome(context.ports, context.by, { id: item.id, successor }, outcome)

// Jira's bulk edit runs as a task. Each item is checked against what Jira reads back once the
// task ends, so the outcome never rests on the task's own report alone.
const settle = async (context: ApplyContext, bulk: BulkRun, refused: string[]) => {
  const assignees = await context.ports.jira.readAssignees(bulk.items.map(({ refId }) => refId))
  for (const item of bulk.items) {
    const outcome: Outcome =
      assignees[item.refId] === bulk.successor
        ? { status: 'applied', reason: null, previousOwner: bulk.previousOwner }
        : {
            status: 'failed',
            reason: refused.includes(item.refId) ? 'REFUSED' : 'UNKNOWN',
            previousOwner: bulk.previousOwner,
          }
    await record(context, item, bulk.successor, outcome)
  }
}

const waitForTask = async (
  context: ApplyContext,
  cursor: ApplyCursor,
  bulk: BulkRun,
): Promise<Advanced> => {
  const task = await context.ports.jira.readBulkTask(bulk.taskId)
  if (task.state === 'running') return { cursor, waiting: true }
  await settle(context, bulk, task.refused)
  return { cursor: { ...cursor, bulk: null }, waiting: false }
}

const readAssignees = async (context: ApplyContext, batch: ChosenItem[]) => {
  try {
    return await context.ports.jira.readAssignees(batch.map(({ refId }) => refId))
  } catch (error) {
    const outcome = failureOutcome(error, null)
    for (const item of batch) await record(context, item, item.successor, outcome)
    return undefined
  }
}

const toMove = async (context: ApplyContext, batch: ChosenItem[]): Promise<ChosenItem[]> => {
  const { handover, checks } = context
  const assignees = await readAssignees(context, batch)
  if (assignees === undefined) return []
  const moving: ChosenItem[] = []
  for (const item of batch) {
    const refused = await refusalFor(checks, item, item.successor)
    if (refused !== null) {
      await record(context, item, item.successor, {
        status: 'failed',
        reason: refused,
        previousOwner: null,
      })
      continue
    }
    if (!(item.refId in assignees)) {
      await record(context, item, item.successor, {
        status: 'not_visible',
        reason: 'NOT_VISIBLE',
        previousOwner: null,
      })
      continue
    }
    const owner = assignees[item.refId] ?? null
    const decision = decide({ owner, blocked: null }, handover.leaverAccountId, item.successor)
    if (decision === 'move') moving.push(item)
    else {
      await record(context, item, item.successor, {
        status: decision === 'already_moved' ? 'applied' : decision,
        reason: null,
        previousOwner: decision === 'already_moved' ? null : owner,
      })
    }
  }
  return moving
}

const startTask = async (context: ApplyContext, cursor: ApplyCursor, moving: ChosenItem[]) => {
  const [first] = moving as [ChosenItem]
  const leaver = context.handover.leaverAccountId
  try {
    const taskId = await context.ports.jira.assignWorkItems(
      moving.map(({ refId }) => refId),
      first.successor,
    )
    const items = moving.map(({ id, refId }) => ({ id, refId }))
    return { ...cursor, bulk: { taskId, successor: first.successor, previousOwner: leaver, items } }
  } catch (error) {
    const outcome = failureOutcome(error, leaver)
    for (const item of moving) await record(context, item, first.successor, outcome)
    return cursor
  }
}

export const moveWorkItems = async (
  context: ApplyContext,
  cursor: ApplyCursor,
): Promise<Advanced> => {
  if (cursor.bulk !== null) return waitForTask(context, cursor, cursor.bulk)
  const pending = await context.ports.items.pending(context.handover.id, 'work_item', assigneeBatch)
  const [first] = pending
  if (first === undefined) return { cursor: { ...cursor, kind: cursor.kind + 1 }, waiting: false }
  const batch = pending.filter(({ successor }) => successor === first.successor)
  const moving = await toMove(context, batch)
  if (moving.length === 0) return { cursor, waiting: false }
  return { cursor: await startTask(context, cursor, moving), waiting: false }
}
