import { productPath, readJson, type ProductHttp } from '../product-http'
import type { Paged } from '../paged'
import type {
  ConfluencePage,
  ConfluencePort,
  ConfluenceSpace,
  ContentType,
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

export const confluenceAdapter = (http: ProductHttp): ConfluencePort => {
  const get = async (path: string) => readJson(await http({ method: 'GET', path }))

  const spacesPage = async <Value>(
    path: string,
    cursor: string | null,
    map: (space: SpaceAnswer) => Value[],
  ): Promise<Paged<Value, string>> => {
    const body = (await get(withCursor(path, cursor))) as Results<SpaceAnswer>
    return { values: (body.results ?? []).flatMap(map), next: cursorIn(body) }
  }

  return {
    listSpaces: async (limit: number) => {
      const body = (await get(
        productPath`/wiki/api/v2/spaces?limit=${limit}`,
      )) as Results<ConfluenceSpace>
      return (body.results ?? []).map(({ id, key, name }) => ({ id, key, name }))
    },

    findPages: async (spaceId, title) => {
      const body = (await get(
        productPath`/wiki/api/v2/pages?space-id=${spaceId}&title=${title}&limit=${pageLimit}`,
      )) as Results<ConfluencePage>
      return (body.results ?? []).map(({ id, title: pageTitle }) => ({ id, title: pageTitle }))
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
      const { id, title } = (await readJson(answer)) as ConfluencePage
      return { id, title }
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

    listPageEditors: async (pageId) => {
      const body = (await get(
        productPath`/wiki/api/v2/pages/${pageId}/versions?limit=${versionLimit}`,
      )) as Results<VersionAnswer>
      return (body.results ?? []).flatMap(({ authorId }) => authorId ?? [])
    },
  }
}
