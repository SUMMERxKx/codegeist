import { describe, expect, test } from 'vitest'
import { listHandovers } from '../../../src/features/handover/list-handovers'
import { devSite, siteAdmin } from '../../fakes/dev-site'

describe('listing handovers', () => {
  test('lists handovers newest first, each with how many items it found', async () => {
    const site = await devSite()
    const start = (leaverAccountId: string) =>
      site.handovers.start({
        leaverAccountId,
        leaverName: null,
        startedBy: siteAdmin.accountId,
        source: 'admin_page',
        requestKey: null,
      })
    const older = (await start('712020:a')).handover
    const newer = (await start('712020:b')).handover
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

    await expect(listHandovers(site)).resolves.toEqual([
      { ...newer, items: 0 },
      { ...older, items: 1 },
    ])
  })
})
