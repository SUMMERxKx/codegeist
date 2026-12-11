import { describe, expect, test } from 'vitest'
import { itemsIn } from '../../../src/platform/db/items'
import { scriptedSql } from './scripted-sql'

const item = {
  itemType: 'filter' as const,
  product: 'jira' as const,
  mode: 'auto' as const,
  refId: '10050',
  title: 'Team filter',
  url: null,
  context: {},
}

describe('items in item', () => {
  test('one statement saves every item found, recording who could see them', async () => {
    const sql = scriptedSql()

    await itemsIn(sql).save('9', 'admin', [item, { ...item, refId: '10051' }])

    expect(sql.changes).toEqual([
      [
        ...['9', 'filter', 'jira', '10050', 'Team filter', null, '{}', 'auto', 'admin'],
        ...['9', 'filter', 'jira', '10051', 'Team filter', null, '{}', 'auto', 'admin'],
      ],
    ])
  })

  test('rows are read with ids as text and context from its JSON', async () => {
    const sql = scriptedSql()
    sql.answer([
      {
        id: 12n,
        item_type: 'filter',
        product: 'jira',
        mode: 'auto',
        ref_id: 10050,
        title: 'Team filter',
        url: null,
        context_json: '{"key":"PAY"}',
      },
    ])

    await expect(itemsIn(sql).list('9', 'jira', null)).resolves.toEqual([
      { ...item, id: '12', context: { key: 'PAY' } },
    ])
    expect(sql.selects).toEqual([['9', 'jira', '', '', '0']])
  })

  test('the next page starts after the last item shown', async () => {
    const sql = scriptedSql()

    await itemsIn(sql).list('9', 'jira', { itemType: 'filter', id: '12' })

    expect(sql.selects).toEqual([['9', 'jira', 'filter', 'filter', '12']])
  })

  test('counts are read as numbers', async () => {
    const sql = scriptedSql()
    sql.answer([{ product: 'jira', item_type: 'filter', mode: 'auto', found: '2' }])

    await expect(itemsIn(sql).count('9')).resolves.toEqual([
      { product: 'jira', itemType: 'filter', mode: 'auto', count: 2 },
    ])
  })

  test('saving nothing sends no statement', async () => {
    const sql = scriptedSql()

    await itemsIn(sql).save('9', 'admin', [])

    expect(sql.changes).toEqual([])
  })

  test('ids, titles and links longer than their columns are cut to fit', async () => {
    const sql = scriptedSql()

    await itemsIn(sql).save('9', 'admin', [
      { ...item, refId: 'r'.repeat(300), title: 't'.repeat(600), url: 'u'.repeat(1100) },
    ])

    const [values] = sql.changes
    expect(values?.slice(3, 6).map((value) => String(value).length)).toEqual([255, 512, 1024])
  })
})
