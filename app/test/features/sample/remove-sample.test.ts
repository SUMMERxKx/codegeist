import { describe, expect, test, vi } from 'vitest'
import { sampleLabel } from '../../../src/features/sample/sample-objects'
import { getSampleSummary } from '../../../src/features/sample/sample-summary'
import type { DevSite } from '../../fakes/dev-site'
import { siteAdmin } from '../../fakes/dev-site'
import {
  lastOf,
  makeSlice,
  productObjects,
  readySite,
  recordsOf,
  removeSlice,
  untilSettled,
} from './sample-site'

const me = siteAdmin.accountId

const madeSite = async () => {
  const site = await readySite()
  await untilSettled(() => makeSlice(site))
  return site
}

// As on the dev site: the service project turned the request down, and the caller may not delete
// work items in the sample project.
const madeLikeTheDevSite = async () => {
  const site = await readySite()
  site.jsm.failNext('createRequest', 'refused')
  await untilSettled(() => makeSlice(site))
  for (let item = 0; item < 6; item += 1) site.jira.failNext('deleteWorkItem', 'not-allowed')
  return site
}

const deletions = (site: DevSite) => {
  const order: string[] = []
  for (const name of [
    'deleteWorkItem',
    'deleteFilter',
    'deleteDashboard',
    'deleteComponent',
  ] as const) {
    const original = site.jira[name].bind(site.jira)
    site.jira[name] = (id) => {
      order.push(`${name} ${id}`)
      return original(id)
    }
  }
  return order
}

describe('removing the sample', () => {
  test('deletes every object it made, newest first, and leaves the two pages', async () => {
    const site = await madeSite()
    const records = recordsOf(site)
    const order = deletions(site)

    const steps = await untilSettled(() => removeSlice(site))

    expect(lastOf(steps)).toEqual({ state: 'done', done: 12, total: 12 })
    const refOf = (seq: number) => records.find((record) => record.seq === seq)?.refId
    expect(order).toEqual([
      `deleteWorkItem ${String(refOf(12))}`,
      `deleteDashboard ${String(refOf(9))}`,
      `deleteFilter ${String(refOf(8))}`,
      ...[7, 6, 5, 4, 3, 2].map((seq) => `deleteWorkItem ${String(refOf(seq))}`),
      `deleteComponent ${String(refOf(1))}`,
    ])
    expect(
      site.confluence.state.pages.filter(({ owner, type }) => owner === me && type === 'page'),
    ).toHaveLength(2)
  })

  test('marks the records removed, and the pages kept', async () => {
    const site = await madeSite()

    await untilSettled(() => removeSlice(site))

    expect(recordsOf(site).map(({ status }) => status)).toEqual([
      ...Array<string>(9).fill('removed'),
      'kept',
      'kept',
      'removed',
    ])
    expect(site.sampleRecords.state.rows.every(({ removedAt }) => removedAt !== null)).toBe(true)
  })

  test('nothing that existed before the sample is touched by making or removing it', async () => {
    const site = await readySite()
    site.jira.state.filters.push({
      id: '1',
      name: 'Sample: team sprint filter',
      owner: 'someone-else',
      projectId: '10000',
    })
    site.jira.addRequest('ITH', 'Offboarding: Priya Shah')
    site.confluence.state.pages.push({
      id: '2',
      title: 'Sample: team notes',
      spaceId: '98305',
      owner: me,
      type: 'page',
      path: null,
      editors: [],
    })
    const before = productObjects(site)

    await untilSettled(() => makeSlice(site))
    await untilSettled(() => removeSlice(site))

    const after = productObjects(site)
    expect(after.workItems).toEqual(before.workItems)
    expect(after.filters).toEqual(before.filters)
    expect(after.dashboards).toEqual(before.dashboards)
    expect(after.components).toEqual(before.components)
    expect(after.pages.slice(0, before.pages.length)).toEqual(before.pages)
    expect(after.pages.slice(before.pages.length).map(({ title }) => title)).toEqual([
      'Sample: payments API runbook',
      'Sample: team onboarding notes',
    ])
  })

  test('removing twice is safe: the second time finds nothing and calls no product', async () => {
    const site = await madeSite()
    await untilSettled(() => removeSlice(site))
    const order = deletions(site)

    await expect(removeSlice(site)).resolves.toEqual({ state: 'done', done: 0, total: 0 })
    expect(order).toEqual([])
  })

  test('runs in short slices and resumes after a closed browser', async () => {
    const site = await madeSite()
    site.clock.tickMs = 3_000
    const first = await removeSlice(site)
    site.clock.advance(3_600_000)

    const rest = await untilSettled(() => removeSlice(site))

    expect(first).toMatchObject({ state: 'running', total: 12 })
    expect(lastOf(rest)).toEqual({ state: 'done', done: 12, total: 12 })
    expect(
      productObjects(site).workItems.filter(({ labels }) => labels.includes(sampleLabel)),
    ).toEqual([])
  })

  test('a crash after a delete, before its record closed, finishes on the next slice', async () => {
    const site = await madeSite()
    const close = site.sampleRecords.close.bind(site.sampleRecords)
    vi.spyOn(site.sampleRecords, 'close').mockImplementationOnce(() =>
      Promise.reject(new Error('Forge function timed out')),
    )
    await expect(removeSlice(site)).rejects.toThrow('timed out')
    vi.mocked(site.sampleRecords.close).mockImplementation(close)

    const steps = await untilSettled(() => removeSlice(site))

    expect(lastOf(steps)).toEqual({ state: 'done', done: 12, total: 12 })
    expect(recordsOf(site).find(({ seq }) => seq === 12)?.status).toBe('not_visible')
    expect(
      site.jira.state.workItems.filter(({ summary }) => summary.startsWith('Offboarding')),
    ).toEqual([])
  })

  test('an object someone already deleted is recorded as not visible, and the rest is removed', async () => {
    const site = await madeSite()
    site.jira.state.dashboards = site.jira.state.dashboards.filter(
      ({ name }) => name !== 'Sample: team dashboard',
    )

    const steps = await untilSettled(() => removeSlice(site))

    expect(lastOf(steps)).toEqual({ state: 'done', done: 12, total: 12 })
    expect(recordsOf(site).find(({ seq }) => seq === 9)?.status).toBe('not_visible')
  })

  test('a permission refusal on one object does not stop the others, and its record stays', async () => {
    const site = await madeSite()
    site.jira.failNext('deleteFilter', 'not-allowed')

    expect(lastOf(await untilSettled(() => removeSlice(site)))).toEqual({
      state: 'done',
      done: 12,
      total: 12,
    })
    expect(recordsOf(site).find(({ seq }) => seq === 8)?.status).toBe('created')
    expect(recordsOf(site).filter(({ status }) => status === 'removed')).toHaveLength(9)
    expect(
      site.jira.state.filters.filter(({ owner }) => owner === me).map(({ name }) => name),
    ).toEqual(['Sample: team sprint filter (copy)', 'Sample: team sprint filter'])
  })

  test('work items the caller may not delete are left, and the component after them is still removed', async () => {
    const site = await madeLikeTheDevSite()

    expect(lastOf(await untilSettled(() => removeSlice(site)))).toMatchObject({ state: 'done' })

    const sample = productObjects(site)
    expect(sample.components.map(({ name }) => name)).not.toContain('Sample Payments API')
    expect(sample.filters.map(({ name }) => name)).not.toContain('Sample: team sprint filter')
    expect(sample.dashboards.map(({ name }) => name)).not.toContain('Sample: team dashboard')
    expect(
      sample.workItems.filter(({ labels }) => labels.includes('handover-sample')),
    ).toHaveLength(6)
    expect(
      recordsOf(site)
        .filter(({ status }) => status === 'created')
        .map(({ objectType }) => objectType),
    ).toEqual(Array<string>(6).fill('work_item'))
  })

  test('once the caller may delete them, Remove sample again takes what was refused', async () => {
    const site = await madeLikeTheDevSite()
    await untilSettled(() => removeSlice(site))

    expect(lastOf(await untilSettled(() => removeSlice(site)))).toEqual({
      state: 'done',
      done: 6,
      total: 6,
    })
    expect(
      productObjects(site).workItems.filter(({ labels }) => labels.includes('handover-sample')),
    ).toEqual([])
  })

  test('a refused object is tried once per Remove, not once per slice', async () => {
    const site = await madeSite()
    site.clock.tickMs = 3_000
    const order = deletions(site)
    site.jira.failNext('deleteFilter', 'not-allowed')

    await untilSettled(() => removeSlice(site))

    expect(order.filter((call) => call.startsWith('deleteFilter'))).toHaveLength(1)
  })

  test('a dashboard Jira refuses to delete, as after a handover moved it, is left and the rest removed', async () => {
    const site = await madeSite()
    site.jira.failNext('deleteDashboard', 'refused')

    expect(lastOf(await untilSettled(() => removeSlice(site)))).toEqual({
      state: 'done',
      done: 12,
      total: 12,
    })
    const sample = productObjects(site)
    expect(sample.dashboards.map(({ name }) => name)).toContain('Sample: team dashboard')
    expect(sample.filters.map(({ name }) => name)).not.toContain('Sample: team sprint filter')
    expect(sample.components.map(({ name }) => name)).not.toContain('Sample Payments API')
    expect(
      sample.workItems.filter(({ labels }) => labels.includes('handover-sample')),
    ).toHaveLength(0)
    expect(recordsOf(site).find(({ seq }) => seq === 9)?.status).toBe('created')
    expect((await getSampleSummary(site)).refused).toEqual([
      { type: 'dashboard', count: 1, name: 'Sample: team dashboard' },
    ])
  })

  test('a failure that is not a refusal stops removing with its code, and Try again finishes', async () => {
    const site = await madeSite()
    site.jira.failNext('deleteFilter', 'unavailable')

    expect(lastOf(await untilSettled(() => removeSlice(site)))).toEqual({
      state: 'failed',
      code: 'PRODUCT_UNAVAILABLE',
    })
    expect(recordsOf(site).find(({ seq }) => seq === 8)?.status).toBe('created')
    expect(lastOf(await untilSettled(() => removeSlice(site)))).toMatchObject({ state: 'done' })
    expect(
      site.jira.state.filters.filter(({ owner }) => owner === me).map(({ name }) => name),
    ).toEqual(['Sample: team sprint filter (copy)'])
  })

  test('a remove left part way by version 3.1 carries on, and its kept pages are still counted', async () => {
    const site = await madeSite()
    site.clock.tickMs = 3_000
    await removeSlice(site)
    const row = [...site.steps.state.rows.values()][0]
    const saved = row?.cursor as { plan: unknown; total: number } | undefined
    if (!row || !saved) throw new Error('no saved remove')
    row.cursor = {
      version: 1,
      job: 'remove',
      plan: saved.plan,
      total: saved.total,
      kept: 0,
      notVisible: 0,
    }

    site.clock.tickMs = 0
    expect(lastOf(await untilSettled(() => removeSlice(site)))).toMatchObject({ state: 'done' })
    await expect(getSampleSummary(site)).resolves.toMatchObject({ finished: true, kept: 2 })
  })

  test('removing while the sample is half made removes what was made, and making starts afresh', async () => {
    const site = await readySite()
    site.clock.tickMs = 3_000
    await makeSlice(site)

    await untilSettled(() => removeSlice(site))
    expect(
      recordsOf(site).every(({ status }) => status !== 'created' && status !== 'creating'),
    ).toBe(true)

    site.clock.tickMs = 0
    await expect(untilSettled(() => makeSlice(site))).resolves.toContainEqual({
      state: 'done',
      done: 12,
      total: 12,
    })
  })

  test('an object whose making crashed is found and removed', async () => {
    const site = await readySite()
    const markCreated = site.sampleRecords.markCreated.bind(site.sampleRecords)
    const crash = vi
      .spyOn(site.sampleRecords, 'markCreated')
      .mockImplementation((seq, refId) =>
        seq === 8 ? Promise.reject(new Error('Forge function timed out')) : markCreated(seq, refId),
      )
    await expect(untilSettled(() => makeSlice(site))).rejects.toThrow('timed out')
    crash.mockRestore()

    await untilSettled(() => removeSlice(site))

    expect(
      site.jira.state.filters.filter(({ name }) => name === 'Sample: team sprint filter'),
    ).toEqual([])
    expect(recordsOf(site).find(({ seq }) => seq === 8)?.status).toBe('removed')
  })

  test('what an interrupted attempt made is found later by its reference and removed', async () => {
    const site = await readySite()
    const findFilters = vi.spyOn(site.jira, 'findFilters').mockResolvedValue([])
    const markCreated = site.sampleRecords.markCreated.bind(site.sampleRecords)
    const crash = vi
      .spyOn(site.sampleRecords, 'markCreated')
      .mockImplementation((seq, refId) =>
        seq === 8 ? Promise.reject(new Error('timed out')) : markCreated(seq, refId),
      )
    await expect(untilSettled(() => makeSlice(site))).rejects.toThrow('timed out')
    crash.mockRestore()
    await untilSettled(() => removeSlice(site))
    await expect(getSampleSummary(site)).resolves.toMatchObject({
      unresolved: [{ type: 'filter', count: 1 }],
    })
    findFilters.mockRestore()

    site.jira.failNext('deleteFilter', 'not-allowed')
    await untilSettled(() => removeSlice(site))
    await expect(getSampleSummary(site)).resolves.toMatchObject({
      unresolved: [{ type: 'filter', count: 1 }],
    })
    await untilSettled(() => removeSlice(site))

    await expect(getSampleSummary(site)).resolves.toMatchObject({ made: [], unresolved: [] })
    expect(site.jira.state.filters.map(({ name }) => name)).not.toContain(
      'Sample: team sprint filter',
    )
  })

  test('a sample made before objects carried a reference is removed by its recorded ids', async () => {
    const site = await readySite()
    await untilSettled(() => makeSlice(site))
    for (const row of site.sampleRecords.state.rows) row.marker = null
    for (const item of site.jira.state.workItems) item.labels = []

    await untilSettled(() => removeSlice(site))

    await expect(getSampleSummary(site)).resolves.toMatchObject({
      made: [],
      refused: [],
      unresolved: [],
    })
  })

  test('a record nothing was found for stays unresolved and deletes nothing', async () => {
    const site = await readySite()
    site.jira.failNext('createComponent', 'consent-required')
    await expect(makeSlice(site)).rejects.toMatchObject({ name: 'NEEDS_AUTHENTICATION_ERR' })
    const order = deletions(site)

    await expect(removeSlice(site)).resolves.toEqual({ state: 'done', done: 1, total: 1 })
    expect(order).toEqual([])
    expect(recordsOf(site)).toEqual([
      { seq: 1, objectType: 'component', status: 'unresolved', refId: null },
    ])
    await expect(getSampleSummary(site)).resolves.toMatchObject({
      finished: true,
      unresolved: [{ type: 'component', count: 1, name: 'Sample Payments API' }],
    })
  })

  test('records left without a saved plan are still removed by their ids', async () => {
    const site = await madeSite()
    site.steps.state.rows.clear()

    await expect(untilSettled(() => removeSlice(site))).resolves.toContainEqual({
      state: 'done',
      done: 12,
      total: 12,
    })
    expect(site.jira.state.components.map(({ name }) => name)).toEqual(['Billing'])
  })
})
