import type { Connection, RowDataPacket } from 'mysql2/promise'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { migrations } from '../../../src/platform/db/migrations'
import { itemsIn } from '../../../src/platform/db/items'
import { sampleRecordsIn } from '../../../src/platform/db/sample-records'
import type { SqlPort } from '../../../src/platform/db/sql-port'
import { emptyDatabase, tidbSql } from './tidb'

const handoverId = '7'
const planned = 500

let database: { connection: Connection; drop: () => Promise<void> }

beforeEach(async () => {
  database = await emptyDatabase()
  for (const { statement } of migrations) await database.connection.query(statement)
  await itemsIn(tidbSql(database.connection)).save(
    handoverId,
    'admin',
    Array.from({ length: planned }, (_, index) => ({
      itemType: 'work_item',
      product: 'jira',
      mode: 'auto',
      refId: String(index),
      title: `PAY-${String(index)}`,
      url: null,
      context: {},
    })),
  )
})

afterEach(() => database.drop())

const itemRowsRead = async (): Promise<number> => {
  let read = 0
  const explained: SqlPort = {
    ...tidbSql(database.connection),
    select: async (query, params) => {
      const [steps] = await database.connection.execute<RowDataPacket[]>(
        `EXPLAIN ANALYZE ${query}`,
        [...params],
      )
      for (const step of steps) {
        if (String(step['access object']).startsWith('table:item')) read += Number(step['actRows'])
      }
      return []
    },
  }
  await sampleRecordsIn(explained).hasPlanRows(handoverId, 'admin')
  return read
}

test('asking whether a plan holds sample rows reads no item on a site that never made a sample', async () => {
  await expect(itemRowsRead()).resolves.toBe(0)
})

test('with a sample, only the items it recorded are read, not the whole plan', async () => {
  const samples = sampleRecordsIn(tidbSql(database.connection))
  for (const [seq, refId] of ['3', '4', '90001'].entries()) {
    await samples.begin({
      seq,
      objectType: 'work_item',
      parentRef: 'PAY',
      createdBy: 'me',
      marker: '0a1b2c3d4e5f',
    })
    await samples.markCreated(seq, refId)
  }

  const read = await itemRowsRead()

  expect(read).toBeGreaterThan(0)
  expect(read).toBeLessThan(20)
})
