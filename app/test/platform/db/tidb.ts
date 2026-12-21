import { randomUUID } from 'node:crypto'
import mysql, { type Connection, type ResultSetHeader } from 'mysql2/promise'

type ExecuteValues = Parameters<Connection['execute']>[1]
import type { SqlPort, SqlRow } from '../../../src/platform/db/sql-port'
import { mustBeAllowedHints } from './forge-sql-policy'

export const tidbUrl = process.env.TIDB_URL ?? 'mysql://root@127.0.0.1:4000'

export type ForgeSqlClient = {
  executeDDL: (query: string) => Promise<{ rows: unknown[] }>
  prepare: (query: string) => {
    bindParams: (...params: unknown[]) => { execute: () => Promise<{ rows: unknown }> }
  }
}

const rowsOf = (result: unknown): unknown[] => (Array.isArray(result) ? result : [])

// Forge SQL runs every statement as a server-side prepared statement, so these do too:
// `query` would fill in parameters on the client and accept SQL that Forge refuses.
export const forgeSqlClient = (connection: Connection): ForgeSqlClient => ({
  executeDDL: async (query) => ({ rows: rowsOf((await connection.query(query))[0]) }),
  prepare: (query) => ({
    bindParams: (...params) => ({
      execute: async () => {
        mustBeAllowedHints(query)
        return {
          rows: (await connection.execute(query, params as ExecuteValues))[0],
        }
      },
    }),
  }),
})

export const emptyDatabase = async (): Promise<{
  connection: Connection
  drop: () => Promise<void>
}> => {
  const name = `handover_test_${randomUUID().replaceAll('-', '')}`
  const admin = await mysql.createConnection(tidbUrl)
  await admin.query(`CREATE DATABASE ${name}`)
  await admin.end()
  const connection = await mysql.createConnection({
    uri: `${tidbUrl}/${name}`,
    supportBigNumbers: true,
    bigNumberStrings: true,
  })
  return {
    connection,
    drop: async () => {
      await connection.query(`DROP DATABASE ${name}`)
      await connection.end()
    },
  }
}

export const tidbSql = (connection: Connection): SqlPort => ({
  select: async (query, params) => (await connection.execute(query, [...params]))[0] as SqlRow[],
  change: async (query, params) =>
    ((await connection.execute(query, [...params]))[0] as ResultSetHeader).affectedRows,
})
