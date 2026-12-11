import type { Handover, HandoversPort } from '../../src/platform/db/handovers-port'
import type { FakeItems } from './fake-items'

export type StoredHandover = Handover & { touched: number }

export type FakeHandovers = HandoversPort & { state: { rows: StoredHandover[] } }

const asHandover = ({
  id,
  number,
  leaverAccountId,
  leaverName,
  preparedBy,
  status,
}: StoredHandover): Handover => ({
  id,
  number,
  leaverAccountId,
  leaverName,
  preparedBy,
  status,
})

export const fakeHandovers = (items: FakeItems): FakeHandovers => {
  const state = { rows: [] as StoredHandover[] }
  let clock = 0
  let nextId = 7_000_000_000_000_000_000n
  const openFor = (leaverAccountId: string) =>
    state.rows.find((row) => row.leaverAccountId === leaverAccountId)
  return {
    state,
    start: (handover) => {
      const open = openFor(handover.leaverAccountId)
      if (open) return Promise.resolve({ handover: asHandover(open), created: false })
      nextId += 1n
      clock += 1
      const created: StoredHandover = {
        id: String(nextId),
        number: Math.max(0, ...state.rows.map(({ number }) => number)) + 1,
        leaverAccountId: handover.leaverAccountId,
        leaverName: handover.leaverName,
        preparedBy: handover.startedBy,
        status: 'scanning',
        touched: clock,
      }
      state.rows.push(created)
      return Promise.resolve({ handover: asHandover(created), created: true })
    },
    get: (id) => {
      const row = state.rows.find((stored) => stored.id === id)
      return Promise.resolve(row && asHandover(row))
    },
    listRecent: () =>
      Promise.resolve(
        [...state.rows]
          .sort((a, b) => b.touched - a.touched)
          .slice(0, 50)
          .map((row) => ({
            ...asHandover(row),
            items: items.state.rows.filter(({ handoverId }) => handoverId === row.id).length,
          })),
      ),
    markScanned: (id) => {
      const row = state.rows.find((stored) => stored.id === id && stored.status === 'scanning')
      if (row) {
        clock += 1
        Object.assign(row, { status: 'preparing', touched: clock })
      }
      return Promise.resolve()
    },
    markScanning: (id) => {
      const row = state.rows.find((stored) => stored.id === id && stored.status === 'preparing')
      if (row) {
        clock += 1
        Object.assign(row, { status: 'scanning', touched: clock })
      }
      return Promise.resolve()
    },
    isLeaving: (accountId) => Promise.resolve(openFor(accountId) !== undefined),
  }
}
