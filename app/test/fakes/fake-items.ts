import { pendingLogLimit, successorPageSize } from '../../src/platform/db/items'
import type {
  ItemCount,
  ItemRow,
  ItemsPort,
  PendingLog,
  ItemTally,
  StoredItem,
  SuccessorCount,
} from '../../src/platform/db/items-port'
import type { Role } from '../../src/shared/role'
import { failureQueue, type FailureQueue } from './failures'

export type FakeItemRow = StoredItem & {
  handoverId: string
  pendingLog?: PendingLog | null
  foundAs: string
  previousOwner: string | null
  attempts: number
  appliedAt: number | null
}

export type FakeItems = ItemsPort &
  FailureQueue<keyof ItemsPort> & { state: { rows: FakeItemRow[] } }

const fitted = (item: ItemRow): ItemRow => ({
  ...structuredClone(item),
  title: item.title.slice(0, 512),
  url: item.url?.slice(0, 1024) ?? null,
})

const asItem = (row: FakeItemRow): StoredItem => ({
  id: row.id,
  itemType: row.itemType,
  product: row.product,
  mode: row.mode,
  refId: row.refId,
  title: row.title,
  url: row.url,
  context: structuredClone(row.context),
  included: row.included,
  successor: row.successor,
  chosenBy: row.chosenBy,
  note: row.note,
  status: row.status,
  reason: row.reason,
})

const byPlace = (a: StoredItem, b: StoredItem) =>
  a.itemType.localeCompare(b.itemType) || Number(BigInt(a.id) - BigInt(b.id))

const byId = (a: StoredItem, b: StoredItem) => Number(BigInt(a.id) - BigInt(b.id))

const mostFirst = (a: SuccessorCount, b: SuccessorCount) =>
  b.count - a.count || a.accountId.localeCompare(b.accountId)

const successorsIn = (rows: FakeItemRow[]): SuccessorCount[] => {
  const counts = new Map<string, number>()
  for (const row of rows) {
    if (row.included && row.mode === 'auto' && row.successor !== null) {
      counts.set(row.successor, (counts.get(row.successor) ?? 0) + 1)
    }
  }
  return [...counts.entries()].map(([accountId, count]) => ({ accountId, count })).sort(mostFirst)
}

const freshPlan = {
  included: true,
  successor: null,
  chosenBy: null,
  note: null,
  status: 'planned',
  reason: null,
  previousOwner: null,
  attempts: 0,
  appliedAt: null,
} as const

const onChecklist = (row: FakeItemRow) =>
  row.included &&
  (row.mode === 'manual' ||
    ['not_visible', 'archived', 'not_allowed', 'failed'].includes(row.status))

const clearedRefusal = (row: FakeItemRow) => (row.status === 'planned' ? null : row.reason)

const seenBy = (role: Role) => (row: FakeItemRow) => role === 'admin' || row.foundAs === 'preparer'

export const fakeItems = (): FakeItems => {
  const state = { rows: [] as FakeItemRow[] }
  const failures = failureQueue<keyof ItemsPort>()
  let nextId = 0
  let appliedAt = 0
  const rowsOf = (handoverId: string) => state.rows.filter((row) => row.handoverId === handoverId)
  const one = (handoverId: string, itemId: string) =>
    state.rows.find((row) => row.handoverId === handoverId && row.id === itemId)
  const change = (handoverId: string, itemId: string, values: Partial<FakeItemRow>) => {
    const row = one(handoverId, itemId)
    if (row) Object.assign(row, values)
  }
  return {
    state,
    failNext: failures.failNext,
    save: (handoverId, foundAs, items) =>
      failures.answer('save', () => {
        for (const item of items.map(fitted)) {
          const same = state.rows.find(
            (row) =>
              row.handoverId === handoverId &&
              row.itemType === item.itemType &&
              row.refId === item.refId,
          )
          if (same) {
            Object.assign(same, {
              title: item.title,
              url: item.url,
              context: item.context,
              mode: item.mode,
              foundAs: foundAs === 'preparer' ? 'preparer' : same.foundAs,
            })
          } else {
            nextId += 1
            state.rows.push({ ...item, ...freshPlan, id: String(nextId), handoverId, foundAs })
          }
        }
      }),
    count: (handoverId, role) =>
      failures.answer('count', () => {
        const counts = new Map<string, ItemCount>()
        for (const { product, itemType, mode } of rowsOf(handoverId).filter(seenBy(role))) {
          const key = [product, itemType, mode].join(' ')
          const known = counts.get(key) ?? { product, itemType, mode, count: 0 }
          known.count += 1
          counts.set(key, known)
        }
        return [...counts.keys()].sort().map((key) => counts.get(key) as ItemCount)
      }),
    list: (handoverId, product, after, role) =>
      failures.answer('list', () =>
        rowsOf(handoverId)
          .filter((row) => row.product === product && seenBy(role)(row))
          .sort(byPlace)
          .filter(
            (row) =>
              !after ||
              row.itemType > after.itemType ||
              (row.itemType === after.itemType && BigInt(row.id) > BigInt(after.id)),
          )
          .slice(0, 100)
          .map(asItem),
      ),
    get: (handoverId, itemId, role) =>
      failures.answer('get', () => {
        const row = one(handoverId, itemId)
        return row && seenBy(role)(row) ? asItem(row) : undefined
      }),
    known: (handoverId, refs) =>
      failures.answer('known', () =>
        rowsOf(handoverId)
          .filter((row) =>
            refs.some(({ itemType, refId }) => row.itemType === itemType && row.refId === refId),
          )
          .map(({ itemType, refId }) => ({ itemType, refId })),
      ),
    suggest: (handoverId, itemId, successor) =>
      failures.answer('suggest', () => {
        const row = one(handoverId, itemId)
        if (row && (row.chosenBy === null || row.chosenBy === 'suggestion')) {
          Object.assign(row, {
            successor,
            chosenBy: successor === null ? null : 'suggestion',
            reason: clearedRefusal(row),
          })
        }
      }),
    choose: (handoverId, itemId, successor) =>
      failures.answer('choose', () => {
        const row = one(handoverId, itemId)
        if (row) Object.assign(row, { successor, chosenBy: 'person', reason: clearedRefusal(row) })
      }),
    chooseForAll: (handoverId, successor, itemTypes, onlyUnchosen, role) =>
      failures.answer('chooseForAll', () => {
        const chosen = rowsOf(handoverId).filter(
          (row) =>
            seenBy(role)(row) &&
            row.included &&
            row.status !== 'applied' &&
            itemTypes.includes(row.itemType) &&
            (!onlyUnchosen || row.successor === null),
        )
        for (const row of chosen) {
          Object.assign(row, { successor, chosenBy: 'default', reason: clearedRefusal(row) })
        }
        return chosen.length
      }),
    include: (handoverId, itemId, included) =>
      failures.answer('include', () => {
        change(handoverId, itemId, { included })
      }),
    includeMany: (handoverId, itemIds, included) =>
      failures.answer('includeMany', () => {
        for (const itemId of itemIds) change(handoverId, itemId, { included })
      }),
    note: (handoverId, itemId, note) =>
      failures.answer('note', () => {
        change(handoverId, itemId, { note: note === null ? null : note.slice(0, 1000) })
      }),
    flag: (handoverId, itemId, status, reason) =>
      failures.answer('flag', () => {
        const row = one(handoverId, itemId)
        if (row && row.status !== 'applied') Object.assign(row, { status, reason })
      }),
    pending: (handoverId, itemType, limit) =>
      failures.answer('pending', () =>
        rowsOf(handoverId)
          .filter(
            (row) =>
              row.status === 'planned' &&
              row.included &&
              row.mode === 'auto' &&
              row.successor !== null &&
              row.itemType === itemType,
          )
          .sort(byId)
          .slice(0, limit)
          .map((row) => ({ ...asItem(row), successor: row.successor as string })),
      ),
    record: (handoverId, itemId, { status, reason, previousOwner }, log) =>
      failures.answer('record', () => {
        const row = one(handoverId, itemId)
        if (row?.status !== 'planned' || row.pendingLog != null) return false
        appliedAt += 1
        Object.assign(row, {
          status,
          reason,
          pendingLog: structuredClone(log),
          previousOwner: previousOwner ?? row.previousOwner,
          attempts: row.attempts + 1,
          appliedAt: status === 'applied' ? appliedAt : row.appliedAt,
        })
        return true
      }),
    pendingLogs: (handoverId) =>
      failures.answer('pendingLogs', () =>
        rowsOf(handoverId)
          .flatMap((row) => (row.pendingLog ? [structuredClone(row.pendingLog)] : []))
          .slice(0, pendingLogLimit),
      ),
    acknowledgeLog: (handoverId, itemId, key) =>
      failures.answer('acknowledgeLog', () => {
        const row = one(handoverId, itemId)
        if (row?.pendingLog?.key === key) row.pendingLog = null
      }),
    retryFailed: (handoverId) =>
      failures.answer('retryFailed', () => {
        const failed = rowsOf(handoverId).filter((row) => row.status === 'failed')
        for (const row of failed) Object.assign(row, { status: 'planned', reason: null })
        return failed.length
      }),
    forgetPreparerFinds: (handoverId) =>
      failures.answer('forgetPreparerFinds', () => {
        const found = rowsOf(handoverId).filter((row) => row.foundAs === 'preparer')
        for (const row of found) row.foundAs = 'admin'
        return found.length
      }),
    tally: (handoverId, role) =>
      failures.answer('tally', () => {
        const tally = new Map<string, ItemTally>()
        for (const row of rowsOf(handoverId).filter(seenBy(role))) {
          const facts = {
            mode: row.mode,
            included: row.included,
            status: row.status,
            chosen: row.successor !== null,
            flagged: row.reason !== null,
          }
          const key = JSON.stringify(facts)
          const known = tally.get(key) ?? { ...facts, count: 0 }
          known.count += 1
          tally.set(key, known)
        }
        return [...tally.values()]
      }),
    successors: (handoverId, role, after) =>
      failures.answer('successors', () =>
        successorsIn(rowsOf(handoverId).filter(seenBy(role)))
          .filter((row) => after === null || mostFirst(row, after) > 0)
          .slice(0, successorPageSize),
      ),
    countSuccessors: (handoverId, role) =>
      failures.answer(
        'countSuccessors',
        () => successorsIn(rowsOf(handoverId).filter(seenBy(role))).length,
      ),
    forSuccessor: (handoverId, accountId, limit) =>
      failures.answer('forSuccessor', () =>
        rowsOf(handoverId)
          .filter((row) => row.successor === accountId && row.included && row.mode === 'auto')
          .sort(byPlace)
          .slice(0, limit)
          .map(asItem),
      ),
    checklist: (handoverId, limit) =>
      failures.answer('checklist', () =>
        rowsOf(handoverId).filter(onChecklist).sort(byPlace).slice(0, limit).map(asItem),
      ),
    titled: (handoverId, titles, role, limit) =>
      failures.answer('titled', () =>
        rowsOf(handoverId)
          .filter((row) => titles.includes(row.title) && seenBy(role)(row))
          .sort(byId)
          .slice(0, limit)
          .map(asItem),
      ),
    inheritedBy: (accountId, limit) =>
      failures.answer('inheritedBy', () =>
        state.rows
          .filter((row) => row.successor === accountId && row.status === 'applied')
          .sort((a, b) => (b.appliedAt ?? 0) - (a.appliedAt ?? 0) || byId(b, a))
          .slice(0, limit)
          .map((row) => ({ ...asItem(row), handoverId: row.handoverId })),
      ),
  }
}
