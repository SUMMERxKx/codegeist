import type { ItemTally } from '../../platform/db/items-port'

export type Progress = { done: number; total: number }

const moving = (row: ItemTally) => row.mode === 'auto' && row.included && row.chosen

export const applyProgress = (tally: ItemTally[]): Progress =>
  tally.filter(moving).reduce(
    (sum, row) => ({
      done: sum.done + (row.status === 'planned' ? 0 : row.count),
      total: sum.total + row.count,
    }),
    { done: 0, total: 0 },
  )
