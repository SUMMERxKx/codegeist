import { readableConfluence } from './readable-confluence'
import { productPath, readJson, type ProductHttp } from '../product-http'
import type { Paged } from '../paged'
import type {
  ConfluencePage,
  ConfluencePort,
  ConfluenceSpace,
  ContentType,
  LivePage,
  OwnedContent,
} from './confluence-port'

type Results<Value> = { results?: Value[]; _links?: { next?: string } }

type SearchResult = {
  content?: { id: string; type: string; title: string; _links?: { webui?: string } }
  resultGlobalContainer?: { displayUrl?: string }
}

type SpaceAnswer = ConfluenceSpace & {
  spaceOwnerId?: string | null
  dataPolicy?: { anyContentBlocked?: boolean }
}

type VersionAnswer = { authorId?: string }

type PropertyAnswer = { key?: string; value?: unknown }

type PageLinks = { _links?: { base?: string; webui?: string } }

type PageAnswer = PageLinks & {
  id: string
  title: string
  spaceId?: string
  status: string
  ownerId?: string | null
  version?: { number?: number }
  body?: { storage?: { value?: string } }
  operations?: { results?: { operation?: string }[] }
}

const pageLimit = 5
export const versionLimit = 50
const searchLimit = 50
const spacesPerPage = 250

const contentTypes: readonly ContentType[] = [
  'page',
  'blogpost',
  'whiteboard',
  'database',
  'embed',
  'folder',
]

const isContentType = (type: string): type is ContentType =>
  (contentTypes as readonly string[]).includes(type)

const cursorIn = (body: Results<unknown>): string | null => {
  const next = body._links?.next
  return next === undefined ? null : new URLSearchParams(next.split('?')[1]).get('cursor')
}

const withCursor = (path: string, cursor: string | null) =>
  cursor === null ? path : `${path}${productPath`&cursor=${cursor}`}`

const spaceKeyIn = (displayUrl: string | undefined) =>
  displayUrl === undefined ? null : (/^\/spaces\/([^/]+)/.exec(displayUrl)?.[1] ?? null)

const toOwnedContent = ({ content, resultGlobalContainer }: SearchResult): OwnedContent[] => {
  if (!content || !isContentType(content.type)) return []
  const webui = content._links?.webui
  return [
    {
      id: content.id,
      type: content.type,
      title: content.title,
      spaceKey: spaceKeyIn(resultGlobalContainer?.displayUrl),
      path: webui === undefined ? null : `/wiki${webui}`,
    },
  ]
}

const cqlText = (value: string) => `"${value.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`

const toSpace = ({ id, key, name }: SpaceAnswer): ConfluenceSpace => ({ id, key, name })

// Confluence lists what the caller may do with a page. An empty list says nothing either way,
// so only a list without "update" counts as no edit right.
const mayEdit = (operations: PageAnswer['operations']) => {
  const listed = operations?.results ?? []
  return listed.length === 0 || listed.some(({ operation }) => operation === 'update')
}

const urlOf = ({ _links }: PageLinks) =>
  _links?.base === undefined || _links.webui === undefined ? null : `${_links.base}${_links.webui}`

const toLivePage = (page: PageAnswer): LivePage => ({
  id: page.id,
  title: page.title,
  spaceId: page.spaceId ?? '',
  url: urlOf(page),
  status: page.status,
  ownerId: page.ownerId ?? null,
  version: page.version?.number ?? 0,
  storageBody: page.body?.storage?.value ?? '',
  canEdit: mayEdit(page.operations),
})

export const confluenceAdapter = (http: ProductHttp): ConfluencePort => {
  const get = async (path: string) => readJson(await http({ method: 'GET', path }))

  const putPage = async (
    page: LivePage,
    storageBody: string,
    message: string,
    change: { ownerId?: string },
  ) => {
    await readJson(
      await http({
        method: 'PUT',
        path: productPath`/wiki/api/v2/pages/${page.id}`,
        body: {
          id: page.id,
          status: 'current',
          title: page.title,
          body: { representation: 'storage', value: storageBody },
          version: { number: page.version + 1, message },
          ...change,
        },
      }),
    )
  }

  const spacesPage = async <Value>(
    path: string,
    cursor: string | null,
    map: (space: SpaceAnswer) => Value[],
  ): Promise<Paged<Value, string>> => {
    const body = (await get(withCursor(path, cursor))) as Results<SpaceAnswer>
    return { values: (body.results ?? []).flatMap(map), next: cursorIn(body) }
  }

  return {
    readable: (refs) => readableConfluence(http, refs),
    listSpaces: async (limit: number) => {
      const body = (await get(
        productPath`/wiki/api/v2/spaces?limit=${limit}`,
      )) as Results<ConfluenceSpace>
      return (body.results ?? []).map(({ id, key, name }) => ({ id, key, name }))
    },

    findPages: async (spaceId, title) => {
      const body = (await get(
        productPath`/wiki/api/v2/pages?space-id=${spaceId}&title=${title}&body-format=storage&limit=${pageLimit}`,
      )) as Results<PageAnswer>
      return (body.results ?? []).map((page) => ({
        id: page.id,
        title: page.title,
        storageBody: page.body?.storage?.value ?? '',
      }))
    },

    createPage: async (page) => {
      const answer = await http({
        method: 'POST',
        path: '/wiki/api/v2/pages',
        body: {
          spaceId: page.spaceId,
          status: 'current',
          title: page.title,
          body: { representation: 'storage', value: page.storageBody },
        },
      })
      const created = (await readJson(answer)) as ConfluencePage & PageLinks
      return { id: created.id, title: created.title, url: urlOf(created) }
    },

    findContentOwnedBy: async (accountId, cursor) => {
      const cql = `owner = ${cqlText(accountId)} AND type IN (${contentTypes.join(', ')}) ORDER BY id`
      const body = (await get(
        withCursor(productPath`/wiki/rest/api/search?cql=${cql}&limit=${searchLimit}`, cursor),
      )) as Results<SearchResult>
      return { values: (body.results ?? []).flatMap(toOwnedContent), next: cursorIn(body) }
    },

    listSpaceOwners: (cursor) =>
      spacesPage(productPath`/wiki/api/v2/spaces?limit=${spacesPerPage}`, cursor, (space) => [
        { ...toSpace(space), ownerAccountId: space.spaceOwnerId ?? null },
      ]),

    listSpacesBlockingApps: (cursor) =>
      spacesPage(
        productPath`/wiki/api/v2/data-policies/spaces?limit=${spacesPerPage}`,
        cursor,
        (space) => (space.dataPolicy?.anyContentBlocked === true ? [toSpace(space)] : []),
      ),

    readPage: async (pageId) =>
      toLivePage(
        (await get(
          productPath`/wiki/api/v2/pages/${pageId}?body-format=storage&include-operations=true`,
        )) as PageAnswer,
      ),

    changePageOwner: (page, accountId, message) =>
      putPage(page, page.storageBody, message, { ownerId: accountId }),

    writePageBody: (page, storageBody, message) => putPage(page, storageBody, message, {}),

    readPageProperty: async (pageId, key) => {
      const body = (await get(
        productPath`/wiki/api/v2/pages/${pageId}/properties?key=${key}`,
      )) as Results<PropertyAnswer>
      return body.results?.find((property) => property.key === key)?.value
    },

    addPageProperty: async (pageId, key, value) => {
      await readJson(
        await http({
          method: 'POST',
          path: productPath`/wiki/api/v2/pages/${pageId}/properties`,
          body: { key, value },
        }),
      )
    },

    listPageEditors: async (pageId) => {
      const body = (await get(
        productPath`/wiki/api/v2/pages/${pageId}/versions?limit=${versionLimit}`,
      )) as Results<VersionAnswer>
      return (body.results ?? []).flatMap(({ authorId }) => authorId ?? [])
    },
  }
}
