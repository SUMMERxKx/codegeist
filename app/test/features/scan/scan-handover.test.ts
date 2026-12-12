import { describe, expect, test, vi } from 'vitest'
import { scanHandover } from '../../../src/features/scan/scan-handover'
import { scanStepKey } from '../../../src/features/scan/scan-cursor'
import { collectorNames } from '../../../src/features/scan/collectors'
import { leaseMs, sliceBudgetMs } from '../../../src/platform/steps/run-slice'
import type { Step } from '../../../src/shared/step'
import { devSite, siteAdmin, type DevSite } from '../../fakes/dev-site'
import { rateLimitSeconds } from '../../fakes/failures'
import { makeSlice, readySite, untilSettled } from '../sample/sample-site'

const me = siteAdmin.accountId
const searches = collectorNames.length

const startFor = async (site: DevSite, leaverAccountId = me) =>
  (
    await site.handovers.start({
      leaverAccountId,
      leaverName: 'Ines Garcia',
      startedBy: me,
      source: 'admin_page',
      requestKey: null,
    })
  ).handover

const scanSlice = (site: DevSite, handoverId: string): Promise<Step> =>
  scanHandover(site, siteAdmin, { handoverId })

const found = (site: DevSite) =>
  site.items.state.rows
    .map(({ itemType, product, mode, refId }) => `${product} ${itemType} ${mode} ${refId}`)
    .sort()

const cleanScan = async () => {
  const site = await devSite()
  const handover = await startFor(site)
  await untilSettled(() => scanSlice(site, handover.id))
  return found(site)
}

describe('scanning for what a leaver owns', () => {
  test('one slice with time to spare searches everything and finishes the scan', async () => {
    const site = await devSite()
    const handover = await startFor(site)

    await expect(scanSlice(site, handover.id)).resolves.toEqual({
      state: 'done',
      done: searches,
      total: searches,
    })
    await expect(site.handovers.get(handover.id)).resolves.toMatchObject({ status: 'preparing' })
  })

  test('each item is kept with its product and how it moves', async () => {
    const site = await devSite()
    const handover = await startFor(site)

    await scanSlice(site, handover.id)

    expect(found(site)).toEqual(
      expect.arrayContaining([
        'confluence whiteboard manual 98400',
        'jira work_item auto 10020',
        'jsm approval manual 10501',
        'jsm request manual 10500',
      ]),
    )
    expect(site.items.state.rows.every(({ foundAs }) => foundAs === 'admin')).toBe(true)
  })

  test('after Create sample, the scan finds the sample footprint for the caller', async () => {
    const site = await readySite()
    await untilSettled(() => makeSlice(site))
    const handover = await startFor(site)

    await untilSettled(() => scanSlice(site, handover.id))

    const titles = site.items.state.rows.map(({ itemType, title }) => `${itemType}: ${title}`)
    expect(
      titles.filter((title) => title.startsWith('work_item: ') && title.includes('payments')),
    ).not.toHaveLength(0)
    expect(titles).toEqual(
      expect.arrayContaining([
        'filter: Sample: team sprint filter',
        'dashboard: Sample: team dashboard',
        'component_lead: Sample Payments API',
        'page: Sample: payments API runbook',
        'page: Sample: team onboarding notes',
        expect.stringMatching(/^request: ITH-\d+ Offboarding: /) as string,
      ]),
    )
  })

  test('a scan cut into many short slices resumes from its cursor and finds the same', async () => {
    const site = await devSite()
    site.clock.tickMs = sliceBudgetMs
    const handover = await startFor(site)

    const steps = await untilSettled(() => scanSlice(site, handover.id))

    expect(steps.length).toBeGreaterThan(searches)
    expect(steps.at(-1)).toEqual({ state: 'done', done: searches, total: searches })
    expect(found(site)).toEqual(await cleanScan())
  })

  test('a slice that crashes after saving items repeats them on resume without duplicates', async () => {
    const site = await devSite()
    const handover = await startFor(site)
    const save = site.items.save.bind(site.items)
    let saves = 0
    vi.spyOn(site.items, 'save').mockImplementation(async (...args) => {
      await save(...args)
      saves += 1
      if (saves === 5) throw new Error('Forge function timed out')
    })

    await expect(scanSlice(site, handover.id)).rejects.toThrow('timed out')
    await untilSettled(() => scanSlice(site, handover.id))

    expect(found(site)).toEqual(await cleanScan())
  })

  test('a search Jira answers with 404 is named as not searched, and the scan goes on', async () => {
    const site = await devSite()
    const handover = await startFor(site)
    site.jira.failNext('findFiltersOwnedBy', 'not-visible')
    site.confluence.failNext('listSpaceOwners', 'not-allowed')

    await expect(scanSlice(site, handover.id)).resolves.toMatchObject({ state: 'done' })

    const saved = await site.steps.read(scanStepKey(handover.id))
    expect(saved?.cursor).toMatchObject({
      runs: expect.arrayContaining([
        expect.objectContaining({
          collector: 'filters',
          state: 'skipped',
          skippedFor: 'NOT_VISIBLE',
        }),
        expect.objectContaining({
          collector: 'space_owners',
          state: 'skipped',
          skippedFor: 'NOT_ALLOWED',
        }),
      ]) as unknown,
    })
  })

  test('a site without Confluence is named as not connected for its searches', async () => {
    const site = await devSite()
    const handover = await startFor(site)
    site.confluence.failNext('findContentOwnedBy', 'not-connected')

    await scanSlice(site, handover.id)

    const saved = await site.steps.read(scanStepKey(handover.id))
    expect(saved?.cursor).toMatchObject({
      runs: expect.arrayContaining([
        expect.objectContaining({
          collector: 'confluence_content',
          skippedFor: 'PRODUCT_NOT_CONNECTED',
        }),
      ]) as unknown,
    })
  })

  test('a 429 at the start of a slice pauses the scan for as long as Jira asks', async () => {
    const site = await devSite()
    const handover = await startFor(site)
    site.jira.failNext('listProjects', 'rate-limited')

    const step = await scanSlice(site, handover.id)

    expect(step).toEqual({
      state: 'paused',
      until: new Date(site.clock.now() + rateLimitSeconds * 1000).toISOString(),
    })
    await expect(untilSettled(() => scanSlice(site, handover.id))).resolves.toContainEqual({
      state: 'done',
      done: searches,
      total: searches,
    })
  })

  test('a 429 after some searches keeps their progress, and the next slice pauses on it', async () => {
    const site = await devSite()
    const handover = await startFor(site)
    site.jira.failNext('findFiltersOwnedBy', 'rate-limited')
    site.jira.failNext('findFiltersOwnedBy', 'rate-limited')

    const first = await scanSlice(site, handover.id)
    const second = await scanSlice(site, handover.id)

    expect(first).toMatchObject({ state: 'running' })
    expect(first.state === 'running' && first.done).toBeGreaterThan(0)
    expect(second).toMatchObject({ state: 'paused' })
    await expect(untilSettled(() => scanSlice(site, handover.id))).resolves.toContainEqual(
      expect.objectContaining({ state: 'done' }),
    )
  })

  test('Atlassian down with no time to wait stops the slice, and Try again carries on', async () => {
    const site = await devSite()
    const handover = await startFor(site)
    site.jira.failNext('listProjects', 'unavailable')

    await expect(scanSlice(site, handover.id)).resolves.toEqual({
      state: 'failed',
      code: 'PRODUCT_UNAVAILABLE',
    })
    await expect(scanSlice(site, handover.id)).resolves.toMatchObject({ state: 'done' })
  })

  test('a second scan of the same handover while one runs is told it is busy', async () => {
    const site = await devSite()
    const handover = await startFor(site)
    await site.steps.takeLease(scanStepKey(handover.id), {
      owner: 'other',
      now: site.clock.now(),
      until: site.clock.now() + leaseMs,
    })

    await expect(scanSlice(site, handover.id)).resolves.toEqual({ state: 'busy' })
  })

  test('scanning a finished handover again answers done without searching again', async () => {
    const site = await devSite()
    const handover = await startFor(site)
    await scanSlice(site, handover.id)
    const listProjects = vi.spyOn(site.jira, 'listProjects')

    await expect(scanSlice(site, handover.id)).resolves.toMatchObject({ state: 'done' })
    expect(listProjects).not.toHaveBeenCalled()
  })

  test('an unknown handover is not visible', async () => {
    const site = await devSite()

    await expect(scanSlice(site, '424242')).rejects.toMatchObject({ code: 'NOT_VISIBLE' })
  })

  test('one leaver’s scan never saves items under another handover', async () => {
    const site = await devSite()
    const mine = await startFor(site)
    const theirs = await startFor(site, '712020:aaaaaaaa-0000-4000-8000-000000000002')

    await scanSlice(site, mine.id)
    await scanSlice(site, theirs.id)

    const ofTheirs = site.items.state.rows.filter(({ handoverId }) => handoverId === theirs.id)
    expect(ofTheirs.map(({ refId }) => refId)).not.toContain('10020')
  })
})
