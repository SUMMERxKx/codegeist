import type {
  Handover,
  HandoverPage,
  HandoversPort,
  HandoverStatus,
} from '../../src/platform/db/handovers-port'
import type { FakeItems } from './fake-items'

export type StoredHandover = Handover & { touched: number; open: boolean; page?: HandoverPage }

export type FakeHandovers = HandoversPort & { state: { rows: StoredHandover[] } }

const asHandover = ({
  id,
  number,
  leaverAccountId,
  leaverName,
  preparedBy,
  status,
  defaultSuccessor,
  requestKey,
}: StoredHandover): Handover => ({
  id,
  number,
  leaverAccountId,
  leaverName,
  preparedBy,
  status,
  defaultSuccessor,
  requestKey,
})

const closed = (status: HandoverStatus) => status === 'done' || status === 'cancelled'

export const fakeHandovers = (items: FakeItems): FakeHandovers => {
  const state = { rows: [] as StoredHandover[] }
  let clock = 0
  let nextId = 7_000_000_000_000_000_000n
  const openFor = (leaverAccountId: string) =>
    state.rows.find(
      (row) => row.open && !closed(row.status) && row.leaverAccountId === leaverAccountId,
    )
  return {
    state,
    start: (handover) => {
      const open = openFor(handover.leaverAccountId)
      if (open) return Promise.resolve({ handover: asHandover(open), created: false })
      for (const row of state.rows) {
        if (row.leaverAccountId === handover.leaverAccountId && closed(row.status)) row.open = false
      }
      nextId += 1n
      clock += 1
      const created: StoredHandover = {
        id: String(nextId),
        number: Math.max(0, ...state.rows.map(({ number }) => number)) + 1,
        leaverAccountId: handover.leaverAccountId,
        leaverName: handover.leaverName,
        preparedBy: handover.startedBy,
        status: 'scanning',
        defaultSuccessor: null,
        requestKey: handover.requestKey,
        touched: clock,
        open: true,
      }
      state.rows.push(created)
      return Promise.resolve({ handover: asHandover(created), created: true })
    },
    get: (id) => {
      const row = state.rows.find((stored) => stored.id === id)
      return Promise.resolve(row && asHandover(row))
    },
    latestForRequest: (requestKey) => {
      const [latest] = state.rows
        .filter((row) => row.requestKey === requestKey)
        .sort((a, b) => b.number - a.number)
      return Promise.resolve(latest && asHandover(latest))
    },
    byNumber: (number) => {
      const row = state.rows.find((stored) => stored.number === number)
      return Promise.resolve(row && asHandover(row))
    },
    latestForLeaver: (leaverAccountId) => {
      const [latest] = state.rows
        .filter((row) => row.leaverAccountId === leaverAccountId)
        .sort((a, b) => b.number - a.number)
      return Promise.resolve(latest && asHandover(latest))
    },
    linkRequest: (id, requestKey) => {
      const row = state.rows.find((stored) => stored.id === id && stored.requestKey === null)
      if (row) {
        clock += 1
        Object.assign(row, { requestKey, touched: clock })
      }
      return Promise.resolve(row !== undefined)
    },
    listOpen: (preparedBy) => {
      const rows = state.rows
        .filter(
          (row) => !closed(row.status) && (preparedBy === null || row.preparedBy === preparedBy),
        )
        .sort((a, b) => b.touched - a.touched)
      return Promise.resolve({
        handovers: rows.slice(0, 50).map((row) => ({
          ...asHandover(row),
          items: items.state.rows.filter(({ handoverId }) => handoverId === row.id).length,
        })),
        more: rows.length > 50,
      })
    },
    listRecent: (preparedBy) =>
      Promise.resolve(
        state.rows
          .filter((row) => preparedBy === null || row.preparedBy === preparedBy)
          .sort((a, b) => b.touched - a.touched)
          .slice(0, 50)
          .map((row) => ({
            ...asHandover(row),
            items: items.state.rows.filter(({ handoverId }) => handoverId === row.id).length,
          })),
      ),
    move: (id, from, to) => {
      const row = state.rows.find((stored) => stored.id === id && stored.status === from)
      if (row) {
        clock += 1
        Object.assign(row, { status: to, touched: clock })
      }
      return Promise.resolve(row !== undefined)
    },
    close: (id, from, to) => {
      const row = state.rows.find((stored) => stored.id === id && stored.status === from)
      if (row) {
        clock += 1
        Object.assign(row, { status: to, touched: clock, open: false })
      }
      return Promise.resolve(row !== undefined)
    },
    setDefaultSuccessor: (id, accountId) => {
      const row = state.rows.find((stored) => stored.id === id)
      if (row) {
        clock += 1
        Object.assign(row, { defaultSuccessor: accountId, touched: clock })
      }
      return Promise.resolve()
    },
    setPreparer: (id, status, preparedBy) => {
      const row = state.rows.find((stored) => stored.id === id && stored.status === status)
      if (row) {
        clock += 1
        Object.assign(row, { preparedBy, touched: clock })
      }
      return Promise.resolve(row !== undefined)
    },
    isLeaving: (accountId) => Promise.resolve(openFor(accountId) !== undefined),
    pageOf: (id) =>
      Promise.resolve(structuredClone(state.rows.find((stored) => stored.id === id)?.page)),
    savePage: (id, page) => {
      const row = state.rows.find((stored) => stored.id === id)
      if (row) {
        clock += 1
        Object.assign(row, { page: structuredClone(page), touched: clock })
      }
      return Promise.resolve()
    },
  }
}
