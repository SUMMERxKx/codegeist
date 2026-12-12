import { describe, expect, test } from 'vitest'
import { listHandovers } from '../../../src/features/handover/list-handovers'
import type { Caller } from '../../../src/shared/pipeline'
import { devSite, siteAdmin, type DevSite } from '../../fakes/dev-site'

const sam = '712020:aaaaaaaa-0000-4000-8000-000000000002'
const ines: Caller = { accountId: sam, role: 'preparer' }

const start = (site: DevSite, leaverAccountId: string, startedBy = siteAdmin.accountId) =>
  site.handovers.start({
    leaverAccountId,
    leaverName: null,
    startedBy,
    source: 'admin_page',
    requestKey: null,
  })

describe('listing handovers', () => {
  test('lists handovers newest first, each with how many items it found', async () => {
    const site = await devSite()
    const older = (await start(site, '712020:a')).handover
    const newer = (await start(site, '712020:b')).handover
    await site.items.save(older.id, 'admin', [
      {
        itemType: 'filter',
        product: 'jira',
        mode: 'auto',
        refId: '1',
        title: 'Filter',
        url: null,
        context: {},
      },
    ])

    await expect(listHandovers(site, siteAdmin)).resolves.toEqual({
      handovers: [
        { ...newer, items: 0 },
        { ...older, items: 1 },
      ],
      people: { [siteAdmin.accountId]: { name: 'Ines Garcia', email: 'ines@example.com' } },
    })
  })

  test('a Jira admin sees every handover, a preparer only the ones they prepare', async () => {
    const site = await devSite()
    const byAdmin = (await start(site, '712020:a')).handover
    const bySam = (await start(site, '712020:b', sam)).handover

    const forAdmin = await listHandovers(site, siteAdmin)
    const forSam = await listHandovers(site, ines)

    expect(forAdmin.handovers.map(({ id }) => id)).toEqual([bySam.id, byAdmin.id])
    expect(forSam.handovers.map(({ id }) => id)).toEqual([bySam.id])
    expect(Object.keys(forSam.people)).toEqual([sam])
  })
})
