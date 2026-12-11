import type { ItemTally, StoredItem } from '../../platform/db/items-port'

export type { ItemReason, Refusal } from '../../platform/db/items-port'

export type ItemState =
  | 'ready'
  | 'choose'
  | 'refused'
  | 'failed'
  | 'excluded'
  | 'by_hand'
  | 'moved'
  | 'changed'
  | 'gone'
  | 'not_allowed'

export type StateCounts = Record<ItemState, number>

type Facts = Pick<ItemTally, 'mode' | 'included' | 'status' | 'chosen' | 'flagged'>

const afterCheck: Record<Exclude<ItemTally['status'], 'planned'>, ItemState> = {
  applied: 'moved',
  changed: 'changed',
  not_visible: 'gone',
  archived: 'gone',
  not_allowed: 'not_allowed',
  failed: 'failed',
}

export const stateOf = ({ mode, included, status, chosen, flagged }: Facts): ItemState => {
  if (!included) return 'excluded'
  if (mode === 'manual') return 'by_hand'
  if (status !== 'planned') return afterCheck[status]
  if (!chosen) return 'choose'
  return flagged ? 'refused' : 'ready'
}

export const itemStateOf = (item: StoredItem): ItemState =>
  stateOf({ ...item, chosen: item.successor !== null, flagged: item.reason !== null })

const noStates: StateCounts = {
  ready: 0,
  choose: 0,
  refused: 0,
  failed: 0,
  excluded: 0,
  by_hand: 0,
  moved: 0,
  changed: 0,
  gone: 0,
  not_allowed: 0,
}

export const countStates = (tally: ItemTally[]): StateCounts =>
  tally.reduce(
    (counts, row) => {
      const state = stateOf(row)
      return { ...counts, [state]: counts[state] + row.count }
    },
    { ...noStates },
  )

export const blockers = (counts: StateCounts): number => counts.choose + counts.refused

export const needsSuccessor = (state: ItemState): boolean =>
  state === 'choose' || state === 'refused'
