import { describe, expect, test } from 'vitest'
import { findBlockedSpaces } from '../../../../src/features/item-types/blocked-space/find'
import { devSite, siteAdmin } from '../../../fakes/dev-site'
import { collectAll } from '../collect-all'
import { collectorFailures } from '../collector-failures'

const me = siteAdmin.accountId

describe('naming Confluence spaces that block apps', () => {
  test('a site whose spaces block no app names none', async () => {
    const site = await devSite()

    await expect(collectAll(findBlockedSpaces, site, me)).resolves.toEqual({
      found: [],
      skipped: null,
      calls: 1,
    })
  })

  test('a space whose data policy blocks apps is named, so it is checked by hand', async () => {
    const site = await devSite()
    const [blocked] = site.confluence.state.spaces
    if (!blocked) throw new Error('the recordings need a space')
    blocked.blocksApps = true

    await expect(collectAll(findBlockedSpaces, site, me)).resolves.toMatchObject({
      found: [
        {
          itemType: 'blocked_space',
          refId: blocked.id,
          title: `${blocked.name} (${blocked.key})`,
          url: `/wiki/spaces/${blocked.key}`,
          context: { spaceKey: blocked.key },
        },
      ],
    })
  })

  test('every page of spaces is read', async () => {
    const site = await devSite()
    site.confluence.state.spaces = Array.from({ length: 51 }, (_, index) => ({
      id: String(index),
      key: `S${String(index)}`,
      name: `Space ${String(index)}`,
      owner: null,
      blocksApps: true,
    }))

    await expect(collectAll(findBlockedSpaces, site, me)).resolves.toMatchObject({ calls: 2 })
  })

  collectorFailures(findBlockedSpaces, (site, failure) => {
    site.confluence.failNext('listSpacesBlockingApps', failure)
  })
})
