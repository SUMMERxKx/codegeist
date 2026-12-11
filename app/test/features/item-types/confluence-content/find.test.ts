import { describe, expect, test } from 'vitest'
import { findConfluenceContent } from '../../../../src/features/item-types/confluence-content/find'
import { devSite, siteAdmin } from '../../../fakes/dev-site'
import { collectAll } from '../collect-all'
import { collectorFailures } from '../collector-failures'

const me = siteAdmin.accountId

const owned = (id: string, type: 'page' | 'embed' | 'folder') => ({
  id,
  title: `Thing ${id}`,
  spaceId: '98305',
  owner: me,
  type,
  path: `/wiki/spaces/IT/x/${id}`,
  editors: [],
})

describe('finding Confluence content the leaver owns', () => {
  test('finds what they own with its kind, space and link', async () => {
    const site = await devSite()

    const { found } = await collectAll(findConfluenceContent, site, me)

    expect(found).toEqual([
      {
        itemType: 'whiteboard',
        refId: '98400',
        title: 'Payments architecture',
        url: '/wiki/spaces/IT/whiteboard/98400',
        context: { spaceKey: 'IT' },
      },
    ])
  })

  test('a smart link is found as a smart link, and a folder as a folder', async () => {
    const site = await devSite()
    site.confluence.state.pages = [owned('1', 'embed'), owned('2', 'folder')]

    const { found } = await collectAll(findConfluenceContent, site, me)

    expect(found.map(({ itemType }) => itemType)).toEqual(['smart_link', 'folder'])
  })

  test('someone who owns nothing has nothing found', async () => {
    const site = await devSite()

    await expect(collectAll(findConfluenceContent, site, '712020:nobody')).resolves.toMatchObject({
      found: [],
    })
  })

  test('every page of results is read by its cursor', async () => {
    const site = await devSite()
    site.confluence.state.pages = Array.from({ length: 75 }, (_, index) =>
      owned(String(index), 'page'),
    )

    const { found, calls } = await collectAll(findConfluenceContent, site, me)

    expect(calls).toBe(2)
    expect(found).toHaveLength(75)
  })

  collectorFailures(findConfluenceContent, (site, failure) => {
    site.confluence.failNext('findContentOwnedBy', failure)
  })
})
