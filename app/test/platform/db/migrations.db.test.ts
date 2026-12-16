import { MigrationRunner } from '@forge/sql/out/migration'
import type { SqlClient } from '@forge/sql/out/sql'
import type { Connection } from 'mysql2/promise'
import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import { enqueueAll, migrations } from '../../../src/platform/db/migrations'
import { emptyDatabase, forgeSqlClient } from './tidb'

const names = migrations.map(({ name }) => name)

let connection: Connection
let drop: () => Promise<void>

const forgeRunner = () =>
  enqueueAll(new MigrationRunner(forgeSqlClient(connection) as unknown as SqlClient))

const tableDefinitions = async () => {
  const [tables] = await connection.query<{ name: string }[] & import('mysql2').RowDataPacket[]>(
    "SELECT table_name AS name FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name <> '__migrations' ORDER BY table_name",
  )
  return Promise.all(
    tables.map(async ({ name }) => {
      const [[row]] = await connection.query<import('mysql2').RowDataPacket[]>(
        `SHOW CREATE TABLE ${name}`,
      )
      return String(row?.['Create Table'])
    }),
  )
}

const openHandover = (leaver: string, number: number, open: string | null = leaver) =>
  connection.query(
    `INSERT INTO handover
       (number, leaver_account_id, started_by, prepared_by, source, status, open_leaver_account_id)
     VALUES (?, ?, 'admin', 'admin', 'admin_page', 'scanning', ?)`,
    [number, leaver, open],
  )

beforeEach(async () => {
  ;({ connection, drop } = await emptyDatabase())
})

afterEach(async () => {
  await drop()
})

describe('migrations on TiDB, through the Forge migration runner', () => {
  test('every step applies cleanly to an empty database, in order', async () => {
    await expect(forgeRunner().run()).resolves.toEqual(names)

    const [recorded] = await connection.query<import('mysql2').RowDataPacket[]>(
      'SELECT name FROM __migrations ORDER BY id',
    )
    expect(recorded.map((row) => row['name'] as string)).toEqual(names)
    expect(await tableDefinitions()).toHaveLength(7)
  })

  test('running again changes nothing, through the runner or statement by statement', async () => {
    await forgeRunner().run()
    const before = await tableDefinitions()

    await expect(forgeRunner().run()).resolves.toEqual([])
    for (const { statement } of migrations) await connection.query(statement)

    expect(await tableDefinitions()).toEqual(before)
  })

  test('a database already in production is upgraded with its rows kept', async () => {
    const inProduction = migrations.slice(0, 7)
    const runner = new MigrationRunner(forgeSqlClient(connection) as unknown as SqlClient)
    for (const { name, statement } of inProduction) runner.enqueue(name, statement)
    await runner.run()
    await connection.query(
      `INSERT INTO sample_record (created_by, seq, object_type, ref_id, parent_ref, status)
       VALUES ('admin', 8, 'filter', '10050', 'PAY', 'created')`,
    )

    await expect(forgeRunner().run()).resolves.toEqual(names.slice(7))

    const [kept] = await connection.query<import('mysql2').RowDataPacket[]>(
      'SELECT ref_id, marker, status FROM sample_record',
    )
    expect(kept).toEqual([{ ref_id: '10050', marker: null, status: 'created' }])
  })

  test('database change 1: a second open handover for one leaver is refused', async () => {
    await forgeRunner().run()
    await openHandover('712020:leaver', 1)

    await expect(openHandover('712020:leaver', 2)).rejects.toMatchObject({
      code: 'ER_DUP_ENTRY',
    })
  })

  test('database change 1: closed handovers, kept with an empty column, never collide', async () => {
    await forgeRunner().run()
    await openHandover('712020:leaver', 1, null)
    await openHandover('712020:leaver', 2, null)

    await expect(openHandover('712020:leaver', 3)).resolves.toBeDefined()
  })

  test('database change 1: once a handover closes, the leaver can be started again', async () => {
    await forgeRunner().run()
    await openHandover('712020:leaver', 1)
    await connection.query('UPDATE handover SET open_leaver_account_id = NULL WHERE number = 1')

    await expect(openHandover('712020:leaver', 2)).resolves.toBeDefined()
  })

  test('random ids stay within the integers JavaScript holds exactly', async () => {
    await forgeRunner().run()
    for (let number = 1; number <= 20; number += 1) await openHandover(`712020:l${number}`, number)

    const [rows] =
      await connection.query<import('mysql2').RowDataPacket[]>('SELECT id FROM handover')

    for (const row of rows) expect(Number.isSafeInteger(Number(row['id']))).toBe(true)
  })
})
