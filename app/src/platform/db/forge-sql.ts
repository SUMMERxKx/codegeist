import { sql } from '@forge/sql'
import type { SqlPort, SqlRow } from './sql-port'

export const forgeSql: SqlPort = {
  select: async (query, params) =>
    (
      await sql
        .prepare<SqlRow>(query)
        .bindParams(...params)
        .execute()
    ).rows,
  change: async (query, params) => {
    await sql
      .prepare(query)
      .bindParams(...params)
      .execute()
  },
}
