import { describe, expect, test } from 'vitest'
import { getPlan } from '../../../src/features/handover/get-plan'
import { includeSampleOnly } from '../../../src/features/review/include-sample-only'
import { scanHandover } from '../../../src/features/scan/scan-handover'
import { samplePlan } from '../../../src/features/review/sample-plan'
import { approver, itemOf, preparedSite, submitted } from '../apply/apply-site'
import { makeSlice, readySite, untilSettled } from '../sample/sample-site'
import { siteAdmin } from '../../fakes/dev-site'

const withSample = async () => {
  const site = await readySite()
  await untilSettled(() => makeSlice(site))
  const { handover } = await site.handovers.start({
    leaverAccountId: siteAdmin.accountId,
    leaverName: 'Ines',
    startedBy: approver.accountId,
    source: 'admin_page',
    requestKey: null,
  })
  const ref = { handoverId: handover.id }
  await untilSettled(() => scanHandover(site, approver, ref))
  return { site, ref }
}

describe('including only sample rows', () => {
  test('uses recorded object ids across products and pages, includes excluded sample rows and logs only changes', async () => {
    const { site, ref } = await withSample()
    const sample = await samplePlan(site, ref.handoverId, 'admin')
    expect(sample.sampleIds.size).toBe(12)
    const work = itemOf(site, 'work_item')
    await site.items.save(
      ref.handoverId,
      'admin',
      Array.from({ length: 105 }, (_, i) => ({
        ...work,
        refId: `unrelated-${i}`,
        title: 'Sample: team sprint filter',
      })),
    )
    const recorded = site.items.state.rows.find(({ id }) => sample.sampleIds.has(id))
    if (!recorded) throw new Error('No recorded sample row')
    recorded.title = 'Renamed by the team'
    await site.items.include(ref.handoverId, recorded.id, false)
    const before = site.items.state.rows.length

    await expect(includeSampleOnly(site, approver, ref)).resolves.toEqual({
      included: 12,
      excluded: before - 12,
      changed: before - 12 + 1,
    })
    expect(
      site.items.state.rows
        .filter(({ included }) => included)
        .map(({ id }) => id)
        .sort(),
    ).toEqual([...sample.sampleIds].sort())
    const entries = site.actionLog.state.entries
    expect(entries).toHaveLength(before - 12 + 1)
    expect(
      entries.every(
        ({ actor, action }) =>
          actor === approver.accountId && ['include', 'exclude'].includes(action),
      ),
    ).toBe(true)
    await expect(includeSampleOnly(site, approver, ref)).resolves.toMatchObject({ changed: 0 })
    expect(site.actionLog.state.entries).toHaveLength(entries.length)
  })

  test('a preparer changes only their visible rows and cannot learn about an admin-only sample', async () => {
    const { site, ref } = await withSample()
    const preparer = { ...approver, role: 'preparer' as const }
    await expect(getPlan(site, preparer, ref)).resolves.toMatchObject({ hasSampleRows: false })
    await expect(includeSampleOnly(site, preparer, ref)).rejects.toMatchObject({
      code: 'INVALID_INPUT',
    })
    const { sampleIds } = await samplePlan(site, ref.handoverId, 'admin')
    const visible = site.items.state.rows.filter(({ id }) => sampleIds.has(id)).slice(0, 1)
    await site.items.save(ref.handoverId, 'preparer', visible)
    const other = itemOf(site, 'work_item')
    await site.items.save(ref.handoverId, 'preparer', [{ ...other, refId: 'other' }])
    await expect(includeSampleOnly(site, preparer, ref)).resolves.toEqual({
      included: 1,
      excluded: 1,
      changed: 1,
    })
    expect(site.items.state.rows.filter(({ included }) => !included)).toHaveLength(1)
    await expect(
      includeSampleOnly(site, { accountId: '712020:someone-else', role: 'preparer' }, ref),
    ).rejects.toMatchObject({ code: 'NOT_VISIBLE' })
  })

  test('kept sample pages still identify the sample after Remove sample', async () => {
    const { site, ref } = await withSample()
    for (const record of await site.sampleRecords.listActive()) {
      await site.sampleRecords.close(
        record.seq,
        record.objectType === 'page' ? 'kept' : 'removed',
        site.clock.now(),
      )
    }
    await expect(getPlan(site, approver, ref)).resolves.toMatchObject({ hasSampleRows: true })
    await expect(includeSampleOnly(site, approver, ref)).resolves.toMatchObject({ included: 12 })
  })

  test('no recorded sample or a creating record without an id cannot change a plan', async () => {
    const { site, ref } = await preparedSite()
    await expect(getPlan(site, approver, ref)).resolves.toMatchObject({ hasSampleRows: false })
    await site.sampleRecords.begin({
      seq: 1,
      objectType: 'component',
      parentRef: 'PAY',
      createdBy: approver.accountId,
      marker: '0a1b2c3d4e5f',
    })
    await expect(includeSampleOnly(site, approver, ref)).rejects.toMatchObject({
      code: 'INVALID_INPUT',
    })
    await expect(includeSampleOnly(site, approver, { handoverId: '999' })).rejects.toMatchObject({
      code: 'NOT_VISIBLE',
    })
    expect(site.actionLog.state.entries).toHaveLength(0)
  })

  test('waiting and later stages refuse the control; sent back plans may use it again', async () => {
    const prepared = await preparedSite()
    await submitted(prepared)
    await expect(getPlan(prepared.site, approver, prepared.ref)).resolves.toMatchObject({
      hasSampleRows: false,
    })
    await expect(includeSampleOnly(prepared.site, approver, prepared.ref)).rejects.toMatchObject({
      code: 'LOCKED',
    })
    await prepared.site.handovers.move(prepared.ref.handoverId, 'waiting', 'applying')
    await expect(includeSampleOnly(prepared.site, approver, prepared.ref)).rejects.toMatchObject({
      code: 'INVALID_INPUT',
    })
    const { site, ref } = await withSample()
    await site.handovers.move(ref.handoverId, 'preparing', 'sent_back')
    await expect(getPlan(site, approver, ref)).resolves.toMatchObject({ hasSampleRows: true })
    await expect(includeSampleOnly(site, approver, ref)).resolves.toMatchObject({ included: 12 })
  })
})
