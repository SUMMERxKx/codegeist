import { assigneeBatch } from '../../platform/atlassian/jira/jira-adapter'
import type { BulkTask } from '../../platform/atlassian/jira/jira-port'
import { turnedDown } from '../../platform/atlassian/turned-down'
import type { ChosenItem, Outcome } from '../../platform/db/items-port'
import type { Checkpoint } from '../../platform/steps/run-slice'
import { AppError } from '../../shared/errors'
import { refusalFor } from '../suggest/successor-checks'
import type { ApplyContext } from './apply-context'
import type { ApplyCursor, BulkRun } from './apply-cursor'
import { decide } from './decide'
import { failureOutcome } from './failure-outcome'
import { recordOutcome } from './record-outcome'

export type Advanced = { cursor: ApplyCursor; waiting: boolean; pauseSeconds?: number }

export const unconfirmedWaitMs = 300_000
export const unconfirmedPauseSeconds = 15

const record = (context: ApplyContext, item: { id: string }, successor: string, outcome: Outcome) =>
  recordOutcome(context.ports, context.by, { id: item.id, successor }, outcome)

const assigneesNow = (context: ApplyContext, bulk: BulkRun) =>
  context.ports.jira.readAssignees(bulk.items.map(({ refId }) => refId))

// Each item is checked against what Jira reads back once the change has ended, so the outcome
// never rests on the task's own report alone.
const settle = async (
  context: ApplyContext,
  bulk: BulkRun,
  assignees: Record<string, string | null>,
  reasonFor: (refId: string) => Outcome['reason'],
) => {
  for (const item of bulk.items) {
    const outcome: Outcome =
      assignees[item.refId] === bulk.successor
        ? { status: 'applied', reason: null, previousOwner: bulk.previousOwner }
        : { status: 'failed', reason: reasonFor(item.refId), previousOwner: bulk.previousOwner }
    await record(context, item, bulk.successor, outcome)
  }
}

// Jira forgets a task after a while and shows it only to whoever started it, so a task that
// cannot be read leaves the outcome unknown, the same as a task id that was never received.
const readTask = async (
  context: ApplyContext,
  { taskId }: BulkRun,
): Promise<BulkTask | undefined> => {
  if (taskId === null) return undefined
  try {
    return await context.ports.jira.readBulkTask(taskId)
  } catch (error) {
    const hidden =
      error instanceof AppError && (error.code === 'NOT_VISIBLE' || error.code === 'NOT_ALLOWED')
    if (hidden) return undefined
    throw error
  }
}

// Jira may have accepted the change without Handover hearing so. The same change is never sent
// again from here: the assignees show whether it happened, and it is given time to finish.
const waitForAssignees = async (
  context: ApplyContext,
  cursor: ApplyCursor,
  bulk: BulkRun,
): Promise<Advanced> => {
  const assignees = await assigneesNow(context, bulk)
  const stillWaiting = bulk.items.some(({ refId }) => assignees[refId] === bulk.previousOwner)
  const waitedFor = context.ports.clock.now() - (bulk.askedAt ?? 0)
  if (stillWaiting && waitedFor < unconfirmedWaitMs) {
    return { cursor, waiting: true, pauseSeconds: unconfirmedPauseSeconds }
  }
  await settle(context, bulk, assignees, () => 'BULK_UNCONFIRMED')
  return { cursor: { ...cursor, bulk: null }, waiting: false }
}

const waitForTask = async (
  context: ApplyContext,
  cursor: ApplyCursor,
  bulk: BulkRun,
): Promise<Advanced> => {
  const task = await readTask(context, bulk)
  if (task === undefined) return waitForAssignees(context, cursor, bulk)
  if (task.state === 'running') return { cursor, waiting: true }
  await settle(context, bulk, await assigneesNow(context, bulk), (refId) =>
    task.refused.includes(refId) ? 'REFUSED' : 'UNKNOWN',
  )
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

// The change is saved before Jira is asked for it, and Jira's task id before anything else is
// done, so a run that stops at any point leaves enough behind to never ask for it twice.
const startTask = async (
  context: ApplyContext,
  cursor: ApplyCursor,
  moving: ChosenItem[],
  checkpoint: Checkpoint<ApplyCursor>,
): Promise<Advanced> => {
  const { ports, handover } = context
  const [{ successor }] = moving as [ChosenItem]
  const asked: BulkRun = {
    taskId: null,
    askedAt: ports.clock.now(),
    successor,
    previousOwner: handover.leaverAccountId,
    items: moving.map(({ id, refId }) => ({ id, refId })),
  }
  await checkpoint({ ...cursor, bulk: asked })
  let taskId: string
  try {
    taskId = await ports.jira.assignWorkItems(
      moving.map(({ refId }) => refId),
      successor,
    )
  } catch (error) {
    if (!turnedDown(error)) throw error
    await checkpoint(cursor)
    const outcome = failureOutcome(error, asked.previousOwner)
    for (const item of moving) await record(context, item, successor, outcome)
    return { cursor, waiting: false }
  }
  const accepted = { ...cursor, bulk: { ...asked, taskId } }
  await checkpoint(accepted)
  return { cursor: accepted, waiting: false }
}

export const moveWorkItems = async (
  context: ApplyContext,
  cursor: ApplyCursor,
  checkpoint: Checkpoint<ApplyCursor>,
): Promise<Advanced> => {
  if (cursor.bulk !== null) return waitForTask(context, cursor, cursor.bulk)
  const pending = await context.ports.items.pending(context.handover.id, 'work_item', assigneeBatch)
  const [first] = pending
  if (first === undefined) return { cursor: { ...cursor, kind: cursor.kind + 1 }, waiting: false }
  const batch = pending.filter(({ successor }) => successor === first.successor)
  const moving = await toMove(context, batch)
  if (moving.length === 0) return { cursor, waiting: false }
  return startTask(context, cursor, moving, checkpoint)
}
