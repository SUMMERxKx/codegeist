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
      refused: [],
      unresolved: [],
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
      refused: [],
      unresolved: [],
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
  test('places are named only where something of the sample is', async () => {
    const site = await readySite()
    site.jsm.failNext('createRequest', 'refused')
    await untilSettled(() => makeSlice(site))

    await expect(getSampleSummary(site)).resolves.toMatchObject({
      places: { project: 'Payments (PAY)', space: 'IT Operations (IT)', serviceProject: null },
      skipped: ['REQUEST_REFUSED'],
    })
  })

  test('what a remove was refused is counted and named, and the place it is in is given', async () => {
    const site = await readySite()
    await untilSettled(() => makeSlice(site))
    site.jira.failNext('deleteComponent', 'not-allowed')
    await untilSettled(() => removeSlice(site))

    await expect(getSampleSummary(site)).resolves.toMatchObject({
      job: 'remove',
      finished: true,
      made: [{ type: 'component', count: 1 }],
      places: { project: 'Payments (PAY)', space: null, serviceProject: null },
      refused: [{ type: 'component', count: 1, name: 'Sample Payments API' }],
      kept: 2,
    })
  })

  test('kept pages are counted when a remove stops part way', async () => {
    const site = await readySite()
    await untilSettled(() => makeSlice(site))
    site.jira.failNext('deleteDashboard', 'unavailable')
    await untilSettled(() => removeSlice(site))

    await expect(getSampleSummary(site)).resolves.toMatchObject({
      job: 'remove',
      finished: false,
      kept: 2,
    })
  })

  test('the dev-site run: request turned down, work items refused, the rest removed and the pages kept', async () => {
    const site = await readySite()
    site.jsm.failNext('createRequest', 'refused')
    await untilSettled(() => makeSlice(site))
    for (let item = 0; item < 6; item += 1) site.jira.failNext('deleteWorkItem', 'not-allowed')
    await untilSettled(() => removeSlice(site))

    await expect(getSampleSummary(site)).resolves.toEqual({
      job: 'remove',
      finished: true,
      made: [{ type: 'work_item', count: 6 }],
      places: { project: 'Payments (PAY)', space: null, serviceProject: null },
      skipped: [],
      kept: 2,
      notVisible: 0,
      refused: [{ type: 'work_item', count: 6, name: 'Payments retry job drops failed webhooks' }],
      unresolved: [],
    })
  })
})
