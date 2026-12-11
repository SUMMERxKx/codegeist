import { sql, type UpdateQueryResponse } from '@forge/sql'
import type { SqlPort, SqlRow } from './sql-port'

export const forgeSql: SqlPort = {
  select: async (query, params) =>
    (
      await sql
        .prepare<SqlRow>(query)
        .bindParams(...params)
        .execute()
    ).rows,
  change: async (query, params) =>
    (
      await sql
        .prepare<UpdateQueryResponse>(query)
        .bindParams(...params)
        .execute()
    ).rows.affectedRows,
}
