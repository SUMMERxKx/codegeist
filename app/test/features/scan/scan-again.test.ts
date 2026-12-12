import { describe, expect, test } from 'vitest'
import { scanAgain } from '../../../src/features/scan/scan-again'
import { scanStepKey } from '../../../src/features/scan/scan-cursor'
import { suggestStepKey } from '../../../src/features/suggest/suggest-cursor'
import { leaseMs } from '../../../src/platform/steps/run-slice'
import { devSite, type DevSite, siteAdmin } from '../../fakes/dev-site'
import { me, scannedFor, suggestAll } from '../suggest/suggest-site'

const holdLease = (site: DevSite, handoverId: string) =>
  site.steps.takeLease(suggestStepKey(handoverId), {
    owner: 'someone-else',
    now: site.clock.now(),
    until: site.clock.now() + leaseMs,
  })

describe('scanning a handover again', () => {
  test('clears where the scan and the suggestions stopped, and the handover scans again', async () => {
    const site = await devSite()
    const handover = await scannedFor(site)
    await suggestAll(site, handover.id)

    await expect(scanAgain(site, siteAdmin, { handoverId: handover.id })).resolves.toEqual({
      restarted: true,
    })

    await expect(site.handovers.get(handover.id)).resolves.toMatchObject({ status: 'scanning' })
    await expect(site.steps.read(scanStepKey(handover.id))).resolves.toEqual({
      cursor: null,
      done: false,
      processed: 0,
    })
    await expect(site.steps.read(suggestStepKey(handover.id))).resolves.toMatchObject({
      cursor: null,
      done: false,
    })
  })

  test('keeps the items and suggestions already found until they are found again', async () => {
    const site = await devSite()
    const handover = await scannedFor(site)
    await suggestAll(site, handover.id)
    const items = site.items.state.rows.length
    const suggestions = site.suggestions.state.rows.length

    await scanAgain(site, siteAdmin, { handoverId: handover.id })

    expect(site.items.state.rows).toHaveLength(items)
    expect(site.suggestions.state.rows).toHaveLength(suggestions)
  })

  test('while someone is still suggesting, nothing is cleared and the answer says so', async () => {
    const site = await devSite()
    const handover = await scannedFor(site)
    await suggestAll(site, handover.id)
    await holdLease(site, handover.id)

    await expect(scanAgain(site, siteAdmin, { handoverId: handover.id })).resolves.toEqual({
      restarted: false,
    })
    await expect(site.steps.read(suggestStepKey(handover.id))).resolves.toMatchObject({
      done: true,
    })
    await expect(site.handovers.get(handover.id)).resolves.toMatchObject({ status: 'preparing' })
  })

  test('only a handover being prepared is scanned again, and others keep their places', async () => {
    const site = await devSite()
    const handover = await scannedFor(site)
    await site.handovers.close(handover.id, 'preparing', 'cancelled')

    await expect(scanAgain(site, siteAdmin, { handoverId: handover.id })).rejects.toMatchObject({
      code: 'INVALID_INPUT',
    })
    await expect(site.steps.read(scanStepKey(handover.id))).resolves.toMatchObject({ done: true })
  })

  test('an unknown handover is not visible', async () => {
    const site = await devSite()

    await expect(scanAgain(site, siteAdmin, { handoverId: '424242' })).rejects.toMatchObject({
      code: 'NOT_VISIBLE',
    })
  })

  test('the leaver’s handover is the one scanned again, not a new one', async () => {
    const site = await devSite()
    const handover = await scannedFor(site)

    await scanAgain(site, siteAdmin, { handoverId: handover.id })

    await expect(
      site.handovers.start({
        leaverAccountId: me,
        leaverName: null,
        startedBy: me,
        source: 'admin_page',
        requestKey: null,
      }),
    ).resolves.toMatchObject({ created: false, handover: { id: handover.id } })
  })
})
