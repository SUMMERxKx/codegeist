import type { SqlPort, SqlRow, SqlValue } from '../../../src/platform/db/sql-port'

export type ScriptedSql = SqlPort & {
  changes: SqlValue[][]
  selects: SqlValue[][]
  answer: (...rows: SqlRow[][]) => void
}

// Forge SQL prepares every statement on the server, where LIMIT and OFFSET take only literals.
const boundPaging = /\b(?:LIMIT|OFFSET)\s+\?/i

const preparedOnForge = (query: string): void => {
  if (boundPaging.test(query)) throw new Error(`Incorrect arguments to LIMIT: ${query}`)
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
    select: async (query, params) => {
      await Promise.resolve()
      preparedOnForge(query)
      selects.push([...params])
      return answers.shift() ?? []
    },
    change: async (query, params) => {
      await Promise.resolve()
      preparedOnForge(query)
      changes.push([...params])
    },
  }
}
