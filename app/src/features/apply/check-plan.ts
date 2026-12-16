import { holdPlanForSlice } from '../../platform/steps/hold-plan'
import { assigneeBatch } from '../../platform/atlassian/jira/jira-adapter'
import type { Assignees } from '../../platform/atlassian/jira/jira-port'
import type { Handover } from '../../platform/db/handovers-port'
import type { ItemReason, ItemStatus, StoredItem } from '../../platform/db/items-port'
import { itemPageSize } from '../../platform/db/items'
import { runSlice, type StepJob } from '../../platform/steps/run-slice'
import { AppError } from '../../shared/errors'
import type { Caller } from '../../shared/pipeline'
import type { Step } from '../../shared/step'
import type { HandoverRef } from '../handover/handover-ref'
import { products } from '../item-types/item-kinds'
import { advanceRun, isWaiting } from '../scan/advance-run'
import { refusalFor } from '../suggest/successor-checks'
import { applyContext, type ApplyContext } from './apply-context'
import type { ApplyPorts } from './apply-ports'
import { decide } from './decide'
import { skipFor } from './failure-outcome'
import { movers, type LiveItem } from './movers'
import {
  freshPreviewCursor,
  previewStepKey,
  readPreviewCursor,
  type PreviewCursor,
} from './preview-cursor'

type Live = Pick<LiveItem, 'owner' | 'blocked'>

type Checked = { status: ItemStatus; reason: ItemReason | null }

const needsCheck = (item: StoredItem) =>
  item.included && item.mode === 'auto' && item.status !== 'applied'

const findMore = async ({ ports, handover }: ApplyContext, cursor: PreviewCursor) => {
  const index = cursor.runs.findIndex(isWaiting)
  const run = cursor.runs[index]
  if (run === undefined) return { ...cursor, stage: 'check' as const }
  const search = { leaver: handover.leaverAccountId, role: 'admin' } as const
  const { run: next, found } = await advanceRun(ports, search, run)
  const known = await ports.items.known(handover.id, found)
  await ports.items.save(handover.id, 'admin', found)
  return {
    ...cursor,
    runs: cursor.runs.map((each, at) => (at === index ? next : each)),
    appeared: cursor.appeared + found.length - known.length,
  }
}

// Search lags behind writes, so work items are read in batches that ask Jira to reconcile them.
const workItemOwners = ({ ports }: ApplyContext, page: StoredItem[]) => {
  const batches = new Map<string, Promise<Assignees>>()
  return async (item: StoredItem): Promise<Live> => {
    let batch = batches.get(item.refId)
    if (batch === undefined) {
      const refIds = page
        .slice(page.indexOf(item))
        .filter((each) => each.itemType === 'work_item' && needsCheck(each))
        .slice(0, assigneeBatch)
        .map(({ refId }) => refId)
      batch = ports.jira.readAssignees(refIds)
      for (const refId of refIds) batches.set(refId, batch)
    }
    const assignees = await batch
    if (!(item.refId in assignees)) throw new AppError('NOT_VISIBLE')
    return { owner: assignees[item.refId] ?? null, blocked: null }
  }
}

const checkItem = async (
  context: ApplyContext,
  item: StoredItem,
  read: (item: StoredItem) => Promise<Live>,
): Promise<Checked> => {
  let live: Live
  try {
    live = await read(item)
  } catch (error) {
    const skipped = skipFor(error)
    if (skipped === undefined) throw error
    return { status: skipped, reason: (error as AppError).code }
  }
  const decision = decide(live, context.handover.leaverAccountId, item.successor ?? '')
  if (decision !== 'move' && decision !== 'already_moved') return { status: decision, reason: null }
  const refused =
    item.successor === null ? null : await refusalFor(context.checks, item, item.successor)
  return { status: 'planned', reason: refused }
}

const readerFor = (
  context: ApplyContext,
  item: StoredItem,
  workItems: (item: StoredItem) => Promise<Live>,
) => {
  if (item.itemType === 'work_item') return workItems
  const mover = movers[item.itemType]
  return mover && ((each: StoredItem) => mover(context.ports, each))
}

const nextProduct = (cursor: PreviewCursor): PreviewCursor => {
  const next = products[products.indexOf(cursor.product) + 1]
  return next === undefined
    ? { ...cursor, stage: 'done', product: 'jira', after: null }
    : { ...cursor, product: next, after: null }
}

const checkMore = async (
  context: ApplyContext,
  cursor: PreviewCursor,
  hasTime: () => boolean,
): Promise<PreviewCursor> => {
  const { ports, handover } = context
  const page = await ports.items.list(handover.id, cursor.product, cursor.after, 'admin')
  const workItems = workItemOwners(context, page)
  let at = cursor
  for (const [index, item] of page.entries()) {
    if (index > 0 && !hasTime()) return at
    const read = needsCheck(item) ? readerFor(context, item, workItems) : undefined
    if (read !== undefined) {
      const checked = await checkItem(context, item, read)
      await ports.items.flag(handover.id, item.id, checked.status, checked.reason)
    }
    at = {
      ...at,
      after: { itemType: item.itemType, id: item.id },
      checked: at.checked + (read === undefined ? 0 : 1),
    }
  }
  return page.length < itemPageSize ? nextProduct(at) : at
}

const toCheck = (tally: Awaited<ReturnType<ApplyPorts['items']['tally']>>) =>
  tally
    .filter((row) => row.included && row.mode === 'auto' && row.status !== 'applied')
    .reduce((sum, { count }) => sum + count, 0)

export const previewJob = (
  ports: ApplyPorts,
  handover: Handover,
  caller: Caller,
): StepJob<PreviewCursor> => ({
  key: previewStepKey(handover.id),
  begin: (saved) => {
    const cursor = readPreviewCursor(saved?.cursor)
    return Promise.resolve(
      cursor?.by === caller.accountId ? cursor : freshPreviewCursor(caller.accountId),
    )
  },
  slice: async (cursor, hasTime) => {
    const context = applyContext(ports, handover, caller.accountId)
    let at = cursor
    let calls = 0
    while (at.stage !== 'done' && (calls === 0 || hasTime())) {
      try {
        at =
          at.stage === 'find' ? await findMore(context, at) : await checkMore(context, at, hasTime)
        calls += 1
      } catch (error) {
        if (calls === 0 || !(error instanceof AppError)) throw error
        break
      }
    }
    const finished = at.stage === 'done'
    if (finished && cursor.stage !== 'done') {
      await ports.actionLog.add({
        handoverId: handover.id,
        itemId: null,
        actor: caller.accountId,
        action: 'check',
        result: 'ok',
        from: null,
        to: null,
        detail: null,
      })
    }
    const searched = at.runs.filter((run) => !isWaiting(run)).length
    return {
      cursor: at,
      done: searched + at.checked,
      total:
        at.runs.length +
        Math.max(at.checked, toCheck(await ports.items.tally(handover.id, 'admin'))),
      finished,
    }
  },
})

export const checkPlan = async (
  ports: ApplyPorts,
  caller: Caller,
  { handoverId }: HandoverRef,
): Promise<Step> =>
  holdPlanForSlice(ports, handoverId, async () => {
    const handover = await ports.handovers.get(handoverId)
    if (!handover) throw new AppError('NOT_VISIBLE')
    if (handover.status !== 'waiting') throw new AppError('INVALID_INPUT')
    return runSlice(ports, previewJob(ports, handover, caller))
  })
