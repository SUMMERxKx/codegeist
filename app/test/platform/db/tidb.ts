import { randomUUID } from 'node:crypto'
import mysql, { type Connection } from 'mysql2/promise'
import type { SqlPort, SqlRow } from '../../../src/platform/db/sql-port'

export const tidbUrl = process.env.TIDB_URL ?? 'mysql://root@127.0.0.1:4000'

export type ForgeSqlClient = {
  executeDDL: (query: string) => Promise<{ rows: unknown[] }>
  prepare: (query: string) => {
    bindParams: (...params: unknown[]) => { execute: () => Promise<{ rows: unknown }> }
  }
}

const rowsOf = (result: unknown): unknown[] => (Array.isArray(result) ? result : [])

export const forgeSqlClient = (connection: Connection): ForgeSqlClient => ({
  executeDDL: async (query) => ({ rows: rowsOf((await connection.query(query))[0]) }),
  prepare: (query) => ({
    bindParams: (...params) => ({
      execute: async () => ({ rows: (await connection.query(query, params))[0] }),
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
  select: async (query, params) => (await connection.query(query, [...params]))[0] as SqlRow[],
  change: async (query, params) => {
    await connection.query(query, [...params])
  },
})
