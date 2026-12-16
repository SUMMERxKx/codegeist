import { describe, expect, test } from 'vitest'
import { confluenceAdapter } from '../../../../src/platform/atlassian/confluence/confluence-adapter'
import type { ConfluencePort } from '../../../../src/platform/atlassian/confluence/confluence-port'
import { productPath } from '../../../../src/platform/atlassian/product-http'
import {
  confluenceStateFrom,
  fakeConfluence,
  recordedPageTitle,
} from '../../../fakes/fake-confluence'
import { expectedError, portFailures } from '../../../fakes/failures'
import { recordedHttp, type HttpFailure } from '../../../fakes/recorded-http'
import site from '../../../recordings/confluence/site.json'

type Subject = {
  port: ConfluencePort
  failNext: (operation: keyof ConfluencePort, failure: HttpFailure) => void
}

const me = '712020:aaaaaaaa-0000-4000-8000-000000000001'
const sam = '712020:aaaaaaaa-0000-4000-8000-000000000002'
const ana = '712020:aaaaaaaa-0000-4000-8000-000000000003'
const handoverProperty = { handoverId: '7205759403792794000' }
const newPage = { spaceId: '98305', title: 'Sample: payments API runbook', storageBody: '<p>x</p>' }

const routes: Record<keyof ConfluencePort, string> = {
  readable: `GET ${productPath`/wiki/rest/api/search?cql=${'id IN ("200001", "999999")'}&limit=${100}`}`,
  listSpaces: 'GET /wiki/api/v2/spaces?limit=250',
  findPages: `GET ${productPath`/wiki/api/v2/pages?space-id=${'98305'}&title=${recordedPageTitle}&body-format=storage&limit=${5}`}`,
  createPage: 'POST /wiki/api/v2/pages',
  findContentOwnedBy: `GET ${productPath`/wiki/rest/api/search?cql=${`owner = "${me}" AND type IN (page, blogpost, whiteboard, database, embed, folder) ORDER BY id`}&limit=${50}`}`,
  listSpaceOwners: 'GET /wiki/api/v2/spaces?limit=250',
  listSpacesBlockingApps: 'GET /wiki/api/v2/data-policies/spaces?limit=250',
  listPageEditors: 'GET /wiki/api/v2/pages/200001/versions?limit=50',
  readPage: 'GET /wiki/api/v2/pages/200001?body-format=storage&include-operations=true',
  changePageOwner: 'PUT /wiki/api/v2/pages/200001',
  writePageBody: 'PUT /wiki/api/v2/pages/200001',
  readPageProperty: 'GET /wiki/api/v2/pages/200001/properties?key=handover',
  addPageProperty: 'POST /wiki/api/v2/pages/200001/properties',
}

const call: Record<keyof ConfluencePort, (port: ConfluencePort) => Promise<unknown>> = {
  readable: (port) => port.readable(['200001', '999999'].map((id) => ({ kind: 'content', id }))),
  listSpaces: (port) => port.listSpaces(250),
  findPages: (port) => port.findPages('98305', recordedPageTitle),
  createPage: (port) => port.createPage(newPage),
  findContentOwnedBy: (port) => port.findContentOwnedBy(me, null),
  listSpaceOwners: (port) => port.listSpaceOwners(null),
  listSpacesBlockingApps: (port) => port.listSpacesBlockingApps(null),
  listPageEditors: (port) => port.listPageEditors('200001'),
  readPage: (port) => port.readPage('200001'),
  changePageOwner: async (port) =>
    port.changePageOwner(await port.readPage('200001'), ana, 'Owner changed by Handover'),
  writePageBody: async (port) =>
    port.writePageBody(await port.readPage('200001'), '<p>new</p>', 'Updated by Handover'),
  readPageProperty: (port) => port.readPageProperty('200001', 'handover'),
  addPageProperty: (port) => port.addPageProperty('200001', 'handover', handoverProperty),
}

const subjects: [string, () => Promise<Subject>][] = [
  [
    'adapter over recorded answers',
    () => {
      const http = recordedHttp(site)
      return Promise.resolve({
        port: confluenceAdapter(http),
        failNext: (operation, failure) => {
          http.failNext(routes[operation], failure)
        },
      })
    },
  ],
  [
    'stateful fake',
    async () => {
      const fake = fakeConfluence(await confluenceStateFrom(site, 250, me))
      return { port: fake, failNext: fake.failNext }
    },
  ],
]

describe.each(subjects)('ConfluencePort contract, %s', (_, make) => {
  test('says which content and spaces the caller sees, and leaves out the rest', async () => {
    const { port } = await make()

    await expect(call.readable(port)).resolves.toEqual(['content/200001'])
    await expect(
      port.readable(['98305', '999999'].map((id) => ({ kind: 'space', id }))),
    ).resolves.toEqual(['space/98305'])
  })

  test('finds what a person owns, of the kinds Handover knows, with its space and link', async () => {
    const { port } = await make()

    await expect(port.findContentOwnedBy(me, null)).resolves.toEqual({
      values: [
        {
          id: '98400',
          type: 'whiteboard',
          title: 'Payments architecture',
          spaceKey: 'IT',
          path: '/wiki/spaces/IT/whiteboard/98400',
        },
      ],
      next: null,
    })
  })

  test('lists spaces with their owner', async () => {
    const { port } = await make()

    await expect(port.listSpaceOwners(null)).resolves.toEqual({
      values: [
        {
          id: '98305',
          key: 'IT',
          name: 'IT Operations',
          ownerAccountId: '712020:aaaaaaaa-0000-4000-8000-000000000002',
        },
        { id: '98306', key: 'PAY', name: 'Payments team', ownerAccountId: null },
      ],
      next: null,
    })
  })

  test('lists no space when no data policy blocks apps', async () => {
    const { port } = await make()

    await expect(port.listSpacesBlockingApps(null)).resolves.toEqual({ values: [], next: null })
  })

  test('lists spaces with id, key and name only', async () => {
    const { port } = await make()

    await expect(port.listSpaces(250)).resolves.toEqual([
      { id: '98305', key: 'IT', name: 'IT Operations' },
      { id: '98306', key: 'PAY', name: 'Payments team' },
    ])
  })

  test('lists who wrote each version of a page, newest first', async () => {
    const { port } = await make()

    await expect(port.listPageEditors('200001')).resolves.toEqual([ana, ana, sam])
  })

  test('finds pages in a space by their exact title', async () => {
    const { port } = await make()

    await expect(port.findPages('98305', recordedPageTitle)).resolves.toEqual([
      { id: '200001', title: recordedPageTitle, storageBody: '<p>How payments run.</p>' },
    ])
  })

  test('creates a page and answers its id and title', async () => {
    const { port } = await make()

    await expect(port.createPage(newPage)).resolves.toEqual({
      id: expect.any(String) as string,
      title: newPage.title,
      url: expect.stringMatching(
        /^https:\/\/example\.atlassian\.net\/wiki\/spaces\/IT\/pages\/\d+/,
      ) as string,
    })
  })

  test('reads a page with its owner, version, body and whether the caller may edit it', async () => {
    const { port } = await make()

    await expect(port.readPage('200001')).resolves.toMatchObject({
      id: '200001',
      title: recordedPageTitle,
      spaceId: '98305',
      url: 'https://example.atlassian.net/wiki/spaces/IT/pages/200001/Runbook+payments',
      status: 'current',
      ownerId: sam,
      version: 1,
      canEdit: true,
    })
  })

  test('gives a page a new owner by writing the next version of it', async () => {
    const { port } = await make()

    await expect(
      port.changePageOwner(await port.readPage('200001'), ana, 'Owner changed by Handover'),
    ).resolves.toBeUndefined()
  })

  test('writes a new body as the next version of a page', async () => {
    const { port } = await make()

    await expect(
      port.writePageBody(await port.readPage('200001'), '<p>new</p>', 'Updated by Handover'),
    ).resolves.toBeUndefined()
  })

  test('a page without the handover property answers nothing for it', async () => {
    const { port } = await make()

    await expect(port.readPageProperty('200001', 'handover')).resolves.toBeUndefined()
  })

  test('adds the handover property to a page', async () => {
    const { port } = await make()

    await expect(
      port.addPageProperty('200001', 'handover', handoverProperty),
    ).resolves.toBeUndefined()
  })

  test('a version clash on a body write is a conflict', async () => {
    const { port, failNext } = await make()
    const page = await port.readPage('200001')
    failNext('writePageBody', 'conflict')

    await expect(port.writePageBody(page, '<p>new</p>', 'm')).rejects.toMatchObject({
      code: 'CONFLICT',
    })
  })

  test('refuses to read or move a page the caller cannot see', async () => {
    const { port, failNext } = await make()
    failNext('readPage', 'not-visible')

    await expect(port.readPage('200001')).rejects.toMatchObject({ code: 'NOT_VISIBLE' })
  })

  test('a version clash on the write is a conflict', async () => {
    const { port, failNext } = await make()
    const page = await port.readPage('200001')
    failNext('changePageOwner', 'conflict')

    await expect(port.changePageOwner(page, ana, 'm')).rejects.toMatchObject({ code: 'CONFLICT' })
  })

  const cases = (Object.keys(call) as (keyof ConfluencePort)[]).flatMap((operation) =>
    portFailures.map((failure): [keyof ConfluencePort, HttpFailure] => [operation, failure]),
  )

  test.each(cases)('%s fails with %s like the product does', async (operation, failure) => {
    const { port, failNext } = await make()
    failNext(operation, failure)

    await expect(call[operation](port)).rejects.toMatchObject(expectedError(failure))
  })
})

describe('Confluence fake keeps state', () => {
  test('a page owner change moves the owner and writes the next version', async () => {
    const confluence = fakeConfluence(await confluenceStateFrom(site, 250, me))
    const page = await confluence.readPage('200001')

    await confluence.changePageOwner(page, ana, 'm')

    await expect(confluence.readPage('200001')).resolves.toMatchObject({ ownerId: ana, version: 2 })
    await expect(confluence.changePageOwner(page, me, 'm')).rejects.toMatchObject({
      code: 'CONFLICT',
    })
  })

  test('a written body reads back as the next version, and a stale version is a conflict', async () => {
    const confluence = fakeConfluence(await confluenceStateFrom(site, 250, me))
    const page = await confluence.readPage('200001')

    await confluence.writePageBody(page, '<p>new</p>', 'm')

    await expect(confluence.readPage('200001')).resolves.toMatchObject({
      storageBody: '<p>new</p>',
      version: 2,
    })
    await expect(confluence.writePageBody(page, '<p>again</p>', 'm')).rejects.toMatchObject({
      code: 'CONFLICT',
    })
  })

  test('a page property reads back once added, and is added only once', async () => {
    const confluence = fakeConfluence(await confluenceStateFrom(site, 250, me))

    await confluence.addPageProperty('200001', 'handover', handoverProperty)

    await expect(confluence.readPageProperty('200001', 'handover')).resolves.toEqual(
      handoverProperty,
    )
    await expect(
      confluence.addPageProperty('200001', 'handover', handoverProperty),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    await expect(confluence.readPageProperty('404', 'handover')).rejects.toMatchObject({
      code: 'NOT_VISIBLE',
    })
  })

  test('a page the caller cannot edit answers not visible to a write, as Confluence does', async () => {
    const state = await confluenceStateFrom(site, 250, me)
    const confluence = fakeConfluence({
      ...state,
      pages: state.pages.map((page) => ({ ...page, canEdit: false, status: 'archived' })),
    })
    const page = await confluence.readPage('200001')

    expect(page).toMatchObject({ canEdit: false, status: 'archived' })
    await expect(confluence.changePageOwner(page, ana, 'm')).rejects.toMatchObject({
      code: 'NOT_VISIBLE',
    })
    await expect(confluence.readPage('404')).rejects.toMatchObject({ code: 'NOT_VISIBLE' })
  })

  test('a created page lists its creator as its only editor, and other content has none', async () => {
    const confluence = fakeConfluence(await confluenceStateFrom(site, 250, me))

    const created = await confluence.createPage(newPage)

    await expect(confluence.listPageEditors(created.id)).resolves.toEqual([me])
    await expect(confluence.listPageEditors('98400')).rejects.toMatchObject({
      code: 'NOT_VISIBLE',
    })
  })

  test('a created page is found by its title in its space, owned by the caller', async () => {
    const confluence = fakeConfluence(await confluenceStateFrom(site, 250, me))

    const page = await confluence.createPage(newPage)

    await expect(confluence.findPages('98305', newPage.title)).resolves.toEqual([
      { id: page.id, title: page.title, storageBody: newPage.storageBody },
    ])
    expect(confluence.state.pages.find(({ id }) => id === page.id)?.owner).toBe(me)
  })

  test('a created page reads back with the body it was created with, at version one', async () => {
    const confluence = fakeConfluence(await confluenceStateFrom(site, 250, me))

    const page = await confluence.createPage(newPage)

    await expect(confluence.readPage(page.id)).resolves.toMatchObject({
      storageBody: newPage.storageBody,
      version: 1,
      spaceId: newPage.spaceId,
      url: page.url,
    })
  })

  test('a page in a space the caller cannot see is not visible', async () => {
    const confluence = fakeConfluence(await confluenceStateFrom(site, 250, me))

    await expect(confluence.createPage({ ...newPage, spaceId: '1' })).rejects.toMatchObject({
      code: 'NOT_VISIBLE',
    })
  })

  test('a site with no spaces seeds no pages', async () => {
    const empty = {
      'GET /wiki/api/v2/spaces?limit=250': { status: 200, body: { results: [] } },
      'GET /wiki/api/v2/data-policies/spaces?limit=250': { status: 200, body: { results: [] } },
      [routes.findContentOwnedBy]: { status: 200, body: { results: [] } },
    }

    await expect(confluenceStateFrom(empty, 250, me)).resolves.toEqual({
      spaces: [],
      pages: [],
      me,
    })
  })
})
