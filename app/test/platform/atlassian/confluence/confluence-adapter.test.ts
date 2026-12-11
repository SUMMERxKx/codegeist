import { describe, expect, test } from 'vitest'
import { confluenceAdapter } from '../../../../src/platform/atlassian/confluence/confluence-adapter'
import { productPath } from '../../../../src/platform/atlassian/product-http'
import { recordedHttp } from '../../../fakes/recorded-http'

const owned = (accountId: string) =>
  productPath`/wiki/rest/api/search?cql=${`owner = ${accountId} AND type IN (page, blogpost, whiteboard, database, embed, folder) ORDER BY id`}&limit=${50}`

describe('confluence adapter', () => {
  test('an answer without results lists no spaces', async () => {
    const http = recordedHttp({ 'GET /wiki/api/v2/spaces?limit=1': { status: 200, body: {} } })

    await expect(confluenceAdapter(http).listSpaces(1)).resolves.toEqual([])
  })
})

describe('confluence adapter, pages', () => {
  test('a page is created current, in its space, from storage format', async () => {
    const http = recordedHttp({
      'POST /wiki/api/v2/pages': { status: 200, body: { id: '5', title: 't' } },
    })

    await confluenceAdapter(http).createPage({
      spaceId: '98305',
      title: 't',
      storageBody: '<p>b</p>',
    })

    expect(http.sent[0]?.body).toEqual({
      spaceId: '98305',
      status: 'current',
      title: 't',
      body: { representation: 'storage', value: '<p>b</p>' },
    })
  })

  test('an answer without results finds no pages', async () => {
    const http = recordedHttp({
      'GET /wiki/api/v2/pages?space-id=1&title=t&limit=5': { status: 200, body: {} },
    })

    await expect(confluenceAdapter(http).findPages('1', 't')).resolves.toEqual([])
  })
})

describe('confluence adapter, scan reads', () => {
  const me = '"712020:a"'

  test('the cursor in the next link is sent back for the next page, until there is none', async () => {
    const first = `GET ${owned(me)}`
    const http = recordedHttp({
      [first]: {
        status: 200,
        body: {
          results: [{ content: { id: '1', type: 'page', title: 'One' } }],
          _links: { next: '/rest/api/search?cql=x&cursor=c%3D1&limit=50' },
        },
      },
      [`${first}&cursor=c%3D1`]: {
        status: 200,
        body: { results: [{ content: { id: '2', type: 'blogpost', title: 'Two' } }], _links: {} },
      },
    })
    const confluence = confluenceAdapter(http)

    const page1 = await confluence.findContentOwnedBy('712020:a', null)
    const page2 = await confluence.findContentOwnedBy('712020:a', page1.next)

    expect(page1).toEqual({
      values: [{ id: '1', type: 'page', title: 'One', spaceKey: null, path: null }],
      next: 'c=1',
    })
    expect(page2).toEqual({
      values: [{ id: '2', type: 'blogpost', title: 'Two', spaceKey: null, path: null }],
      next: null,
    })
  })

  test('a quote in an account id cannot change the search', async () => {
    const http = recordedHttp({ [`GET ${owned('"a\\"b"')}`]: { status: 200, body: {} } })

    await expect(confluenceAdapter(http).findContentOwnedBy('a"b', null)).resolves.toEqual({
      values: [],
      next: null,
    })
  })

  test('results of kinds Handover does not know, or without content, are left out', async () => {
    const http = recordedHttp({
      [`GET ${owned(me)}`]: {
        status: 200,
        body: { results: [{ content: { id: '1', type: 'comment', title: 'c' } }, {}] },
      },
    })

    await expect(confluenceAdapter(http).findContentOwnedBy('712020:a', null)).resolves.toEqual({
      values: [],
      next: null,
    })
  })

  test('only spaces whose data policy blocks apps are listed', async () => {
    const http = recordedHttp({
      'GET /wiki/api/v2/data-policies/spaces?limit=250': {
        status: 200,
        body: {
          results: [
            { id: '1', key: 'A', name: 'A', dataPolicy: { anyContentBlocked: true } },
            { id: '2', key: 'B', name: 'B', dataPolicy: { anyContentBlocked: false } },
            { id: '3', key: 'C', name: 'C' },
          ],
        },
      },
      'GET /wiki/api/v2/spaces?limit=250': {
        status: 200,
        body: { results: [{ id: '4', key: 'D', name: 'D' }] },
      },
    })
    const confluence = confluenceAdapter(http)

    await expect(confluence.listSpacesBlockingApps(null)).resolves.toEqual({
      values: [{ id: '1', key: 'A', name: 'A' }],
      next: null,
    })
    await expect(confluence.listSpaceOwners(null)).resolves.toEqual({
      values: [{ id: '4', key: 'D', name: 'D', ownerAccountId: null }],
      next: null,
    })
  })

  test('page versions without an author or without results name no editor', async () => {
    const http = recordedHttp({
      'GET /wiki/api/v2/pages/1/versions?limit=50': {
        status: 200,
        body: { results: [{ authorId: 'a' }, {}] },
      },
      'GET /wiki/api/v2/pages/2/versions?limit=50': { status: 200, body: {} },
    })
    const confluence = confluenceAdapter(http)

    await expect(confluence.listPageEditors('1')).resolves.toEqual(['a'])
    await expect(confluence.listPageEditors('2')).resolves.toEqual([])
  })
})
