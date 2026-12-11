import { afterEach, describe, expect, test } from 'vitest'
import { emptyDatabase, forgeSqlClient, tidbSql } from './tidb'

const open: { drop: () => Promise<void> }[] = []

afterEach(async () => {
  for (const database of open.splice(0)) await database.drop()
})

const database = async () => {
  const opened = await emptyDatabase()
  open.push(opened)
  return opened.connection
}

describe('the TiDB harness runs statements as Forge SQL does', () => {
  test('a bound LIMIT is refused, as Forge SQL refuses it', async () => {
    const sql = tidbSql(await database())

    await expect(sql.select('SELECT 1 AS one LIMIT ?', [1])).rejects.toThrow(
      'Incorrect arguments to LIMIT',
    )
  })

  test('the migration client refuses it too', async () => {
    const client = forgeSqlClient(await database())

    await expect(client.prepare('SELECT 1 AS one LIMIT ?').bindParams(1).execute()).rejects.toThrow(
      'Incorrect arguments to LIMIT',
    )
  })

  test('a literal LIMIT with bound values elsewhere runs', async () => {
    const sql = tidbSql(await database())

    await expect(sql.select('SELECT ? AS one LIMIT 1', ['1'])).resolves.toEqual([{ one: '1' }])
  })
})
