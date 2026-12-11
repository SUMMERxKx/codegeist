import type { SqlPort, SqlRow, SqlValue } from '../../../src/platform/db/sql-port'

export type ScriptedSql = SqlPort & {
  changes: SqlValue[][]
  selects: SqlValue[][]
  answer: (...rows: SqlRow[][]) => void
}

export const scriptedSql = (): ScriptedSql => {
  const answers: SqlRow[][] = []
  const changes: SqlValue[][] = []
  const selects: SqlValue[][] = []
  return {
    changes,
    selects,
    answer: (...rows) => {
      answers.push(...rows)
    },
    select: (_query, params) => {
      selects.push([...params])
      return Promise.resolve(answers.shift() ?? [])
    },
    change: (_query, params) => {
      changes.push([...params])
      return Promise.resolve()
    },
  }
}
