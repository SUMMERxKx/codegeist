import { describe, expect, test } from 'vitest'
import { sampleItemKinds } from '../../../src/platform/db/sample-item-kinds'
import { sampleRecordsIn } from '../../../src/platform/db/sample-records'
import { scriptedSql } from './scripted-sql'

describe('sample records in sample_record', () => {
  test('asking whether a plan holds sample rows binds the handover and the reader’s role', async () => {
    const sql = scriptedSql()
    sql.answer([], [{ found: 1 }])
    const sample = sampleRecordsIn(sql)
    await expect(sample.hasPlanRows('9', 'admin')).resolves.toBe(false)
    await expect(sample.hasPlanRows('9', 'preparer')).resolves.toBe(true)
    expect(sql.selects).toEqual([
      Array.from({ length: sampleItemKinds.length }, () => ['9', 'admin']).flat(),
      Array.from({ length: sampleItemKinds.length }, () => ['9', 'preparer']).flat(),
    ])
  })

  test('known sample refs bind object types and ids, read ids as text and skip an empty lookup', async () => {
    const sql = scriptedSql()
    const records = sampleRecordsIn(sql)
    await expect(records.known([])).resolves.toEqual([])
    expect(sql.selects).toHaveLength(0)
    sql.answer([{ object_type: 'page', ref_id: 200001 }])
    await expect(
      records.known([
        { objectType: 'page', refId: '200001' },
        { objectType: 'filter', refId: '10' },
      ]),
    ).resolves.toEqual([{ objectType: 'page', refId: '200001' }])
    expect(sql.selects).toEqual([['page', '200001', 'filter', '10']])
  })

  test('rows are read with ids as text and numbers as numbers', async () => {
    const sql = scriptedSql()
    sql.answer([
      {
        seq: '2',
        object_type: 'work_item',
        ref_id: 10101,
        parent_ref: 'PAY',
        created_by: '712020:a',
        marker: null,
        status: 'created',
      },
      {
        seq: 3,
        object_type: 'work_item',
        ref_id: null,
        parent_ref: 'PAY',
        created_by: '712020:a',
        marker: '0a1b2c3d4e5f',
        status: 'creating',
      },
    ])

    await expect(sampleRecordsIn(sql).listActive()).resolves.toEqual([
      {
        seq: 2,
        objectType: 'work_item',
        refId: '10101',
        parentRef: 'PAY',
        createdBy: '712020:a',
        marker: null,
        status: 'created',
      },
      {
        seq: 3,
        objectType: 'work_item',
        refId: null,
        parentRef: 'PAY',
        createdBy: '712020:a',
        marker: '0a1b2c3d4e5f',
        status: 'creating',
      },
    ])
    expect(sql.selects).toEqual([[]])
  })

  test('begin, mark created and close bind their values in order', async () => {
    const sql = scriptedSql()
    const records = sampleRecordsIn(sql)

    await records.begin({
      createdBy: '712020:a',
      seq: 2,
      objectType: 'work_item',
      parentRef: 'PAY',
      marker: '0a1b2c3d4e5f',
    })
    await records.markCreated(2, '10101')
    await records.close(2, 'removed', Date.parse('2026-12-11T09:00:00.250Z'))
    await records.leaveUnresolved(3)
    await records.closeUnresolved('0a1b2c3d4e5f', 'removed', Date.parse('2026-12-11T09:00:00.250Z'))

    expect(sql.changes).toEqual([
      ['712020:a', 2, 'work_item', 'PAY', '0a1b2c3d4e5f'],
      ['10101', 2],
      ['removed', '2026-12-11 09:00:00.250', 2],
      [3],
      ['removed', '2026-12-11 09:00:00.250', '0a1b2c3d4e5f'],
    ])
  })

  test('closed counts bind the moment as SQL time and read counts that come back as text', async () => {
    const sql = scriptedSql()
    sql.answer([
      { status: 'kept', closed: '2' },
      { status: 'not_visible', closed: 1 },
    ])

    await expect(
      sampleRecordsIn(sql).countClosedSince(Date.parse('2026-12-11T09:00:00.250Z')),
    ).resolves.toEqual({ kept: 2, not_visible: 1 })
    expect(sql.selects).toEqual([['2026-12-11 09:00:00.250']])
  })
})
