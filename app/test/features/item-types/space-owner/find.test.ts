import { describe, expect, test } from 'vitest'
import { findSpaceOwners } from '../../../../src/features/item-types/space-owner/find'
import { devSite, siteAdmin } from '../../../fakes/dev-site'
import { collectAll } from '../collect-all'
import { collectorFailures } from '../collector-failures'

const me = siteAdmin.accountId

describe('finding spaces the leaver owns', () => {
  test('finds a space they own, named with its key and linked to it', async () => {
    const site = await devSite()
    const [space] = site.confluence.state.spaces
    if (!space) throw new Error('the recordings need a space')
    space.owner = me

    await expect(collectAll(findSpaceOwners, site, me)).resolves.toMatchObject({
      found: [
        {
          itemType: 'space_owner',
          refId: space.id,
          title: `${space.name} (${space.key})`,
          url: `/wiki/spaces/${space.key}`,
          context: { spaceKey: space.key },
        },
      ],
    })
  })

  test('spaces owned by others or by nobody are left out', async () => {
    const site = await devSite()

    await expect(collectAll(findSpaceOwners, site, me)).resolves.toMatchObject({ found: [] })
  })

  test('every page of spaces is read', async () => {
    const site = await devSite()
    site.confluence.state.spaces = Array.from({ length: 60 }, (_, index) => ({
      id: String(index),
      key: `S${String(index)}`,
      name: `Space ${String(index)}`,
      owner: me,
      blocksApps: false,
    }))

    await expect(collectAll(findSpaceOwners, site, me)).resolves.toMatchObject({ calls: 2 })
  })

  collectorFailures(findSpaceOwners, (site, failure) => {
    site.confluence.failNext('listSpaceOwners', failure)
  })
})
