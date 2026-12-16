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
        included: 1,
        chosen_account_id: null,
        chosen_by: null,
        note: null,
        status: 'planned',
        error_code: null,
      },
    ])

    await expect(itemsIn(sql).list('9', 'jira', null, 'admin')).resolves.toEqual([
      {
        ...item,
        id: '12',
        context: { key: 'PAY' },
        included: true,
        successor: null,
        chosenBy: null,
        note: null,
        status: 'planned',
        reason: null,
      },
    ])
    expect(sql.selects).toEqual([['9', 'jira', 'admin', '', '', '0']])
  })

  test('the next page starts after the last item shown', async () => {
    const sql = scriptedSql()

    await itemsIn(sql).list('9', 'jira', { itemType: 'filter', id: '12' }, 'preparer')

    expect(sql.selects).toEqual([['9', 'jira', 'preparer', 'filter', 'filter', '12']])
  })

  test('counts are read as numbers', async () => {
    const sql = scriptedSql()
    sql.answer([{ product: 'jira', item_type: 'filter', mode: 'auto', found: '2' }])

    await expect(itemsIn(sql).count('9', 'admin')).resolves.toEqual([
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

  const row = {
    id: 12n,
    item_type: 'filter',
    product: 'jira',
    mode: 'auto',
    ref_id: '10050',
    title: 'Team filter',
    url: null,
    context_json: '{}',
    included: 0,
    chosen_account_id: '712020:sam',
    chosen_by: 'person',
    note: 'Ask Sam first',
    status: 'failed',
    error_code: 'REFUSED',
  }

  test('a planned item reads back with its choice, note, status and reason', async () => {
    const sql = scriptedSql()
    sql.answer([row], [])
    const items = itemsIn(sql)

    await expect(items.get('9', '12', 'admin')).resolves.toEqual({
      ...item,
      id: '12',
      included: false,
      successor: '712020:sam',
      chosenBy: 'person',
      note: 'Ask Sam first',
      status: 'failed',
      reason: 'REFUSED',
    })
    await expect(items.get('9', '13', 'preparer')).resolves.toBeUndefined()
    expect(sql.selects).toEqual([
      ['9', '12', 'admin'],
      ['9', '13', 'preparer'],
    ])
  })

  test('pending asks for a literal number of rows, never a bound one', async () => {
    const sql = scriptedSql()
    sql.answer([row])

    await expect(itemsIn(sql).pending('9', 'filter', 50)).resolves.toHaveLength(1)
    expect(sql.selects).toEqual([['9', 'filter']])
  })

  test('a successor’s items and the checklist ask for a literal number of rows', async () => {
    const sql = scriptedSql()
    sql.answer([row], [row, row])
    const items = itemsIn(sql)

    await expect(items.forSuccessor('9', '712020:sam', 200)).resolves.toHaveLength(1)
    await expect(items.checklist('9', 0)).resolves.toHaveLength(2)
    expect(sql.selects).toEqual([['712020:sam', '9'], ['9']])
  })

  test('what a person inherited is read with its handover id as text, by account only', async () => {
    const sql = scriptedSql()
    sql.answer([{ ...row, handover_id: 9n }])
    const items = itemsIn(sql)

    await expect(items.inheritedBy('712020:sam', 0)).resolves.toEqual([
      expect.objectContaining({ handoverId: '9' }),
    ])
    expect(sql.selects).toEqual([['712020:sam']])
  })

  test('items by title bind the handover, each title clipped as it was saved, and the reader; none asks nothing', async () => {
    const sql = scriptedSql()
    sql.answer([row])
    const items = itemsIn(sql)
    const long = 'x'.repeat(600)

    await expect(items.titled('9', ['Rotate keys', long], 'preparer', 200)).resolves.toHaveLength(1)
    await expect(items.titled('9', [], 'admin', 200)).resolves.toEqual([])
    expect(sql.selects).toEqual([['9', 'Rotate keys', 'x'.repeat(512), 'preparer']])
  })

  test('known asks for each found item by kind and id, and asks nothing for none', async () => {
    const sql = scriptedSql()
    sql.answer([{ item_type: 'filter', ref_id: 10050 }])
    const items = itemsIn(sql)

    await expect(items.known('9', [item, { ...item, refId: '1' }])).resolves.toEqual([
      { itemType: 'filter', refId: '10050' },
    ])
    await expect(items.known('9', [])).resolves.toEqual([])
    expect(sql.selects).toEqual([['9', 'filter', '10050', 'filter', '1']])
  })

  test('the tally and who gets what are read as booleans and numbers', async () => {
    const sql = scriptedSql()
    sql.answer(
      [{ mode: 'auto', included: 1, status: 'planned', chosen: 1, flagged: 0, found: '4' }],
      [{ chosen_account_id: '712020:sam', found: 4n }],
      [{ found: '51' }],
    )
    const items = itemsIn(sql)

    await expect(items.tally('9', 'admin')).resolves.toEqual([
      { mode: 'auto', included: true, status: 'planned', chosen: true, flagged: false, count: 4 },
    ])
    await expect(items.successors('9', 'admin', null)).resolves.toEqual([
      { accountId: '712020:sam', count: 4 },
    ])
    await expect(items.countSuccessors('9', 'admin')).resolves.toBe(51)
  })

  test('each change names the handover and the item, after the values it sets', async () => {
    const sql = scriptedSql()
    sql.changed(1, 1, 1, 1, 1, 1, 3, 2)
    const items = itemsIn(sql)
    const log = {
      key: 'key-1',
      entry: {
        handoverId: '9',
        itemId: '12',
        actor: '712020:admin',
        action: 'move' as const,
        result: 'applied' as const,
        from: '712020:leaver',
        to: '712020:sam',
        detail: null,
      },
    }

    await items.suggest('9', '12', '712020:sam')
    await items.choose('9', '12', null)
    await items.include('9', '12', false)
    await items.note('9', '12', 'n'.repeat(1200))
    await items.flag('9', '12', 'changed', null)
    await expect(
      items.record(
        '9',
        '12',
        { status: 'applied', reason: null, previousOwner: '712020:leaver' },
        log,
      ),
    ).resolves.toBe(true)
    await expect(
      items.chooseForAll('9', '712020:sam', ['filter', 'page'], true, 'preparer'),
    ).resolves.toBe(3)
    await expect(items.retryFailed('9')).resolves.toBe(2)
    await expect(items.chooseForAll('9', '712020:sam', [], false, 'admin')).resolves.toBe(0)

    expect(sql.changes).toEqual([
      ['712020:sam', '712020:sam', '9', '12'],
      [null, '9', '12'],
      [false, '9', '12'],
      ['n'.repeat(1000), '9', '12'],
      ['changed', null, '9', '12'],
      ['applied', null, '712020:leaver', JSON.stringify(log), 'applied', '9', '12'],
      ['712020:sam', '9', 'preparer', 'filter', 'page'],
      ['9'],
    ])
  })

  test('forgetting the preparer’s finds names the handover', async () => {
    const sql = scriptedSql()
    sql.changed(3)

    await expect(itemsIn(sql).forgetPreparerFinds('9')).resolves.toBe(3)
    expect(sql.changes).toEqual([['9']])
  })

  test('a cleared note is stored as none', async () => {
    const sql = scriptedSql()

    await itemsIn(sql).note('9', '12', null)

    expect(sql.changes).toEqual([[null, '9', '12']])
  })
})
