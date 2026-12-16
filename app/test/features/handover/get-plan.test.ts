import { describe, expect, test } from 'vitest'
import { getPlan } from '../../../src/features/handover/get-plan'
import { scanAgain } from '../../../src/features/scan/scan-again'
import { scanHandover } from '../../../src/features/scan/scan-handover'
import { suggestHandover } from '../../../src/features/suggest/suggest-handover'
import { collectorNames } from '../../../src/features/scan/collectors'
import { devSite, siteAdmin, type DevSite } from '../../fakes/dev-site'
import { makeSlice, readySite, untilSettled } from '../sample/sample-site'

const started = async (site: DevSite) =>
  (
    await site.handovers.start({
      leaverAccountId: siteAdmin.accountId,
      leaverName: 'Ines Garcia',
      startedBy: siteAdmin.accountId,
      source: 'admin_page',
      requestKey: null,
    })
  ).handover

describe('the handover plan', () => {
  test('before the scan runs, the plan shows nothing searched and nothing found', async () => {
    const site = await devSite()
    const handover = await started(site)

    await expect(getPlan(site, siteAdmin, { handoverId: handover.id })).resolves.toEqual({
      handover,
      role: 'admin',
      hasSampleRows: false,
      hidden: 0,
      sentBack: null,
      scan: { finished: false, searched: 0, total: collectorNames.length, notSearched: [] },
      suggest: { finished: false, team: null },
      products: [
        { product: 'jira', total: 0, kinds: [] },
        { product: 'confluence', total: 0, kinds: [] },
        { product: 'jsm', total: 0, kinds: [] },
      ],
      review: {
        states: expect.objectContaining({ ready: 0, choose: 0, moved: 0 }) as unknown,
        successors: [],
        successorTotal: 0,
        people: { [siteAdmin.accountId]: expect.objectContaining({}) as unknown },
        mark: '0',
        throughAi: { count: 0, latest: [] },
      },
      preview: { by: null, finished: false, appeared: 0, notSearched: [] },
      apply: { done: 0, total: 0 },
      page: { written: false, url: null, spaceChosen: false },
    })
  })

  test('after suggestions, the plan counts items by state and says who gets what, by name and email', async () => {
    const site = await devSite()
    const handover = await started(site)
    await untilSettled(() => scanHandover(site, siteAdmin, { handoverId: handover.id }))
    await untilSettled(() => suggestHandover(site, siteAdmin, { handoverId: handover.id }))

    const { review } = await getPlan(site, siteAdmin, { handoverId: handover.id })

    expect(review.states.ready + review.states.choose).toBeGreaterThan(0)
    expect(review.successors.length).toBeGreaterThan(0)
    for (const { accountId } of review.successors) {
      expect(review.people[accountId]?.name).not.toBe('')
    }
    expect(Object.values(review.people)).toContainEqual({
      name: 'Sam Okafor',
      email: 'sam@example.com',
    })
  })

  test('after Create sample and a scan, the counts match the sample, grouped by product', async () => {
    const site = await readySite()
    site.jira.state.workItems = []
    site.jira.state.filters = []
    site.jira.state.dashboards = []
    site.confluence.state.pages = []
    await untilSettled(() => makeSlice(site))
    const handover = await started(site)
    await untilSettled(() => scanHandover(site, siteAdmin, { handoverId: handover.id }))

    const plan = await getPlan(site, siteAdmin, { handoverId: handover.id })

    expect(plan.scan).toEqual({
      finished: true,
      searched: collectorNames.length,
      total: collectorNames.length,
      notSearched: [],
    })
    expect(plan.products).toEqual([
      {
        product: 'jira',
        total: 9,
        kinds: [
          { product: 'jira', itemType: 'component_lead', mode: 'auto', count: 1 },
          { product: 'jira', itemType: 'dashboard', mode: 'auto', count: 1 },
          { product: 'jira', itemType: 'filter', mode: 'auto', count: 1 },
          { product: 'jira', itemType: 'work_item', mode: 'auto', count: 6 },
        ],
      },
      {
        product: 'confluence',
        total: 2,
        kinds: [{ product: 'confluence', itemType: 'page', mode: 'auto', count: 2 }],
      },
      {
        product: 'jsm',
        total: 1,
        kinds: [{ product: 'jsm', itemType: 'request', mode: 'manual', count: 1 }],
      },
    ])
  })

  test('searches that could not run are listed with why', async () => {
    const site = await devSite()
    site.jsm.state.serviceDesks = []
    const handover = await started(site)
    await scanHandover(site, siteAdmin, { handoverId: handover.id })

    const { scan } = await getPlan(site, siteAdmin, { handoverId: handover.id })

    expect(scan.notSearched).toEqual([
      { collector: 'approvals', reason: 'NO_SERVICE_PROJECT' },
      { collector: 'requests', reason: 'NO_SERVICE_PROJECT' },
    ])
  })

  test('once suggestions are made, the plan says so and whether teams were used', async () => {
    const site = await devSite()
    const handover = await started(site)
    await scanHandover(site, siteAdmin, { handoverId: handover.id })
    await suggestHandover(site, siteAdmin, { handoverId: handover.id })

    await expect(getPlan(site, siteAdmin, { handoverId: handover.id })).resolves.toMatchObject({
      suggest: { finished: true, team: 'found' },
    })
  })

  test('scanning again clears the scan and the suggestions, so both run again', async () => {
    const site = await devSite()
    const handover = await started(site)
    await scanHandover(site, siteAdmin, { handoverId: handover.id })
    await suggestHandover(site, siteAdmin, { handoverId: handover.id })

    await scanAgain(site, siteAdmin, { handoverId: handover.id })

    await expect(getPlan(site, siteAdmin, { handoverId: handover.id })).resolves.toMatchObject({
      handover: { status: 'scanning' },
      scan: { finished: false, searched: 0 },
      suggest: { finished: false, team: null },
    })
  })

  test('an unknown handover is not visible', async () => {
    const site = await devSite()

    await expect(getPlan(site, siteAdmin, { handoverId: '9' })).rejects.toMatchObject({
      code: 'NOT_VISIBLE',
    })
  })
})
