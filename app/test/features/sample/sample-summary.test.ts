import { describe, expect, test } from 'vitest'
import { getSampleSummary } from '../../../src/features/sample/sample-summary'
import { devSite } from '../../fakes/dev-site'
import { makeSlice, readySite, removeSlice, untilSettled } from './sample-site'

describe('sample summary for Get started', () => {
  test('before any sample, there is nothing to show', async () => {
    await expect(getSampleSummary(await devSite())).resolves.toEqual({
      job: 'none',
      finished: false,
      made: [],
      places: { project: null, space: null, serviceProject: null },
      skipped: [],
      kept: 0,
      notVisible: 0,
    })
  })

  test('once made, it counts each kind and names where they went', async () => {
    const site = await readySite()
    await untilSettled(() => makeSlice(site))

    await expect(getSampleSummary(site)).resolves.toEqual({
      job: 'make',
      finished: true,
      made: [
        { type: 'component', count: 1 },
        { type: 'work_item', count: 6 },
        { type: 'filter', count: 1 },
        { type: 'dashboard', count: 1 },
        { type: 'page', count: 2 },
        { type: 'request', count: 1 },
      ],
      places: {
        project: 'Payments (PAY)',
        space: 'IT Operations (IT)',
        serviceProject: 'IT Help (ITH)',
      },
      skipped: [],
      kept: 0,
      notVisible: 0,
    })
  })

  test('half made, it says making has not finished and what was skipped', async () => {
    const site = await readySite()
    site.jsm.state.serviceDesks = []
    site.clock.tickMs = 3_000
    await makeSlice(site)

    await expect(getSampleSummary(site)).resolves.toMatchObject({
      job: 'make',
      finished: false,
      skipped: ['NO_SERVICE_PROJECT'],
      places: { serviceProject: null },
    })
  })

  test('once removed, nothing is left but the kept pages, and what was already gone', async () => {
    const site = await readySite()
    await untilSettled(() => makeSlice(site))
    site.jira.state.dashboards = []
    await untilSettled(() => removeSlice(site))

    await expect(getSampleSummary(site)).resolves.toMatchObject({
      job: 'remove',
      finished: true,
      made: [],
      skipped: [],
      kept: 2,
      notVisible: 1,
    })
  })
})
