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
      'GET /wiki/api/v2/pages?space-id=1&title=t&body-format=storage&limit=5': {
        status: 200,
        body: {},
      },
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

describe('confluence adapter, page owners', () => {
  const pagePath = '/wiki/api/v2/pages/7?body-format=storage&include-operations=true'
  const page = (operations: unknown, extra: Record<string, unknown> = {}) =>
    recordedHttp({
      [`GET ${pagePath}`]: {
        status: 200,
        body: { id: '7', title: 't', status: 'current', operations, ...extra },
      },
    })

  test('a page lists update among what the caller may do, so they may edit it', async () => {
    const http = page({ results: [{ operation: 'read' }, { operation: 'update' }] })

    await expect(confluenceAdapter(http).readPage('7')).resolves.toMatchObject({ canEdit: true })
  })

  test('a list without update means the caller may not edit it', async () => {
    const http = page({ results: [{ operation: 'read' }] })

    await expect(confluenceAdapter(http).readPage('7')).resolves.toMatchObject({ canEdit: false })
  })

  test('no list says nothing either way, and missing fields read as none', async () => {
    const http = page(undefined)

    await expect(confluenceAdapter(http).readPage('7')).resolves.toEqual({
      id: '7',
      title: 't',
      spaceId: '',
      url: null,
      status: 'current',
      ownerId: null,
      version: 0,
      storageBody: '',
      canEdit: true,
    })
  })

  test('a page link joins the site base and the page path, and needs both', async () => {
    const links = { base: 'https://example.atlassian.net/wiki', webui: '/spaces/IT/pages/7' }

    await expect(
      confluenceAdapter(page(undefined, { _links: links })).readPage('7'),
    ).resolves.toMatchObject({ url: 'https://example.atlassian.net/wiki/spaces/IT/pages/7' })
    await expect(
      confluenceAdapter(page(undefined, { _links: { webui: links.webui } })).readPage('7'),
    ).resolves.toMatchObject({ url: null })
  })

  test('a created page answers its link when Confluence gives one', async () => {
    const http = recordedHttp({
      'POST /wiki/api/v2/pages': { status: 200, body: { id: '8', title: 'New' } },
    })

    await expect(
      confluenceAdapter(http).createPage({ spaceId: '98305', title: 'New', storageBody: '' }),
    ).resolves.toEqual({
      id: '8',
      title: 'New',
      url: null,
    })
  })

  test('a new body is written with the same title, as the next version, owner untouched', async () => {
    const http = recordedHttp({ 'PUT /wiki/api/v2/pages/7': { status: 200, body: {} } })
    const live = {
      id: '7',
      title: 'Handover HO-4',
      spaceId: '98305',
      url: null,
      status: 'current',
      ownerId: 'a',
      version: 2,
      storageBody: '<p>old</p>',
      canEdit: true,
    }

    await confluenceAdapter(http).writePageBody(live, '<p>new</p>', 'Updated by Handover')

    expect(http.sent[0]?.body).toEqual({
      id: '7',
      status: 'current',
      title: 'Handover HO-4',
      body: { representation: 'storage', value: '<p>new</p>' },
      version: { number: 3, message: 'Updated by Handover' },
    })
  })

  test('a page property is read by its key, and a page without it answers nothing', async () => {
    const path = 'GET /wiki/api/v2/pages/7/properties?key=handover'
    const http = recordedHttp({
      [path]: {
        status: 200,
        body: { results: [{ key: 'handover', value: { handoverId: '9' } }] },
      },
    })

    await expect(confluenceAdapter(http).readPageProperty('7', 'handover')).resolves.toEqual({
      handoverId: '9',
    })
    http.answerNext(path, { status: 200, body: {} })
    await expect(confluenceAdapter(http).readPageProperty('7', 'handover')).resolves.toBeUndefined()
  })

  test('a page property is added with its key and value', async () => {
    const http = recordedHttp({
      'POST /wiki/api/v2/pages/7/properties': { status: 200, body: { id: '1' } },
    })

    await confluenceAdapter(http).addPageProperty('7', 'handover', { handoverId: '9' })

    expect(http.sent[0]?.body).toEqual({ key: 'handover', value: { handoverId: '9' } })
  })

  test('a new owner is written with the same title and body, as the next version', async () => {
    const http = recordedHttp({ 'PUT /wiki/api/v2/pages/7': { status: 200, body: {} } })
    const live = {
      id: '7',
      title: 'Runbook',
      spaceId: '98305',
      url: null,
      status: 'current',
      ownerId: 'a',
      version: 4,
      storageBody: '<p>b</p>',
      canEdit: true,
    }

    await confluenceAdapter(http).changePageOwner(live, 'b', 'Owner changed by Handover')

    expect(http.sent[0]?.body).toEqual({
      id: '7',
      status: 'current',
      title: 'Runbook',
      body: { representation: 'storage', value: '<p>b</p>' },
      version: { number: 5, message: 'Owner changed by Handover' },
      ownerId: 'b',
    })
  })
})
