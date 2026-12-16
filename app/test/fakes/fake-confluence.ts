import { confluenceAdapter } from '../../src/platform/atlassian/confluence/confluence-adapter'
import type {
  ConfluencePage,
  ConfluencePort,
  ConfluenceSpace,
  ContentType,
} from '../../src/platform/atlassian/confluence/confluence-port'
import { AppError } from '../../src/shared/errors'
import { failureQueue, type FailureQueue } from './failures'
import { tokenPageFrom } from './fake-paging'
import { recordedHttp, type Recordings } from './recorded-http'

export type FakePage = ConfluencePage & {
  spaceId: string
  owner: string
  type: ContentType
  path: string | null
  editors: string[]
  status?: string
  version?: number
  canEdit?: boolean
  body?: string
  hidden?: boolean
  properties?: Record<string, unknown>
}

export type FakeSpace = ConfluenceSpace & {
  owner: string | null
  blocksApps: boolean
  hidden?: boolean
}

export type ConfluenceState = { spaces: FakeSpace[]; pages: FakePage[]; me: string }

export type FakeConfluence = ConfluencePort &
  FailureQueue<keyof ConfluencePort> & { state: ConfluenceState }

export const recordedPageTitle = 'Runbook: payments'
export const recordedPageOwner = '712020:aaaaaaaa-0000-4000-8000-000000000002'
export const fakeSiteUrl = 'https://example.atlassian.net'

const urlOf = (page: FakePage) => (page.path === null ? null : `${fakeSiteUrl}${page.path}`)

const asSpace = ({ id, key, name }: ConfluenceSpace): ConfluenceSpace => ({ id, key, name })

export const fakeConfluence = (initial: ConfluenceState): FakeConfluence => {
  const state = structuredClone(initial)
  const failures = failureQueue<keyof ConfluencePort>()
  let nextId = 300000
  const spaceKeyOf = (spaceId: string) => state.spaces.find(({ id }) => id === spaceId)?.key ?? null
  const pageOf = (pageId: string) => {
    const page = state.pages.find(({ id, type }) => id === pageId && type === 'page')
    if (!page) throw new AppError('NOT_VISIBLE')
    return page
  }
  return {
    failNext: failures.failNext,
    state,
    readable: (refs) =>
      failures.answer('readable', () =>
        refs
          .filter(({ kind, id }) =>
            kind === 'space'
              ? state.spaces.some((row) => row.id === id && !row.hidden)
              : state.pages.some(
                  (row) =>
                    row.id === id &&
                    !row.hidden &&
                    state.spaces.some((space) => space.id === row.spaceId && !space.hidden),
                ),
          )
          .map(({ kind, id }) => `${kind}/${id}`),
      ),
    listSpaces: (limit) =>
      failures.answer('listSpaces', () => state.spaces.slice(0, limit).map(asSpace)),
    findPages: (spaceId, title) =>
      failures.answer('findPages', () =>
        state.pages
          .filter(
            (page) => page.type === 'page' && page.spaceId === spaceId && page.title === title,
          )
          .map(({ id, title: pageTitle, body }) => ({
            id,
            title: pageTitle,
            storageBody: body ?? '',
          })),
      ),
    createPage: (page) =>
      failures.answer('createPage', () => {
        const space = state.spaces.find(({ id }) => id === page.spaceId)
        if (!space) throw new AppError('NOT_VISIBLE')
        nextId += 1
        const created = {
          id: String(nextId),
          title: page.title,
          spaceId: page.spaceId,
          owner: state.me,
          type: 'page' as const,
          path: `/wiki/spaces/${space.key}/pages/${String(nextId)}`,
          editors: [state.me],
          body: page.storageBody,
        }
        state.pages.push(created)
        return { id: created.id, title: created.title, url: urlOf(created) }
      }),
    findContentOwnedBy: (accountId, cursor) =>
      failures.answer('findContentOwnedBy', () =>
        tokenPageFrom(
          state.pages
            .filter(({ owner }) => owner === accountId)
            .map(({ id, type, title, spaceId, path }) => ({
              id,
              type,
              title,
              spaceKey: spaceKeyOf(spaceId),
              path,
            })),
          cursor,
        ),
      ),
    listSpaceOwners: (cursor) =>
      failures.answer('listSpaceOwners', () =>
        tokenPageFrom(
          state.spaces.map((space) => ({ ...asSpace(space), ownerAccountId: space.owner })),
          cursor,
        ),
      ),
    listSpacesBlockingApps: (cursor) =>
      failures.answer('listSpacesBlockingApps', () =>
        tokenPageFrom(state.spaces.filter(({ blocksApps }) => blocksApps).map(asSpace), cursor),
      ),
    readPage: (pageId) =>
      failures.answer('readPage', () => {
        const page = pageOf(pageId)
        return {
          id: page.id,
          title: page.title,
          spaceId: page.spaceId,
          url: urlOf(page),
          status: page.status ?? 'current',
          ownerId: page.owner,
          version: page.version ?? 1,
          storageBody: page.body ?? '',
          canEdit: page.canEdit ?? true,
        }
      }),
    changePageOwner: (live, accountId) =>
      failures.answer('changePageOwner', () => {
        const page = pageOf(live.id)
        if (page.canEdit === false) throw new AppError('NOT_VISIBLE')
        if (live.version !== (page.version ?? 1)) throw new AppError('CONFLICT')
        Object.assign(page, { owner: accountId, version: live.version + 1 })
      }),
    writePageBody: (live, storageBody) =>
      failures.answer('writePageBody', () => {
        const page = pageOf(live.id)
        if (page.canEdit === false) throw new AppError('NOT_VISIBLE')
        if (live.version !== (page.version ?? 1)) throw new AppError('CONFLICT')
        Object.assign(page, { body: storageBody, version: live.version + 1, status: 'current' })
      }),
    readPageProperty: (pageId, key) =>
      failures.answer('readPageProperty', () => structuredClone(pageOf(pageId).properties?.[key])),
    addPageProperty: (pageId, key, value) =>
      failures.answer('addPageProperty', () => {
        const page = pageOf(pageId)
        if (page.properties?.[key] !== undefined) throw new AppError('CONFLICT')
        page.properties = { ...page.properties, [key]: structuredClone(value) }
      }),
    listPageEditors: (pageId) =>
      failures.answer('listPageEditors', () => {
        const page = state.pages.find(({ id, type }) => id === pageId && type === 'page')
        if (!page) throw new AppError('NOT_VISIBLE')
        return [...page.editors]
      }),
  }
}

export const confluenceStateFrom = async (
  recordings: Recordings,
  limit: number,
  me: string,
): Promise<ConfluenceState> => {
  const confluence = confluenceAdapter(recordedHttp(recordings))
  const owners = (await confluence.listSpaceOwners(null)).values.slice(0, limit)
  const blocking = new Set(
    (await confluence.listSpacesBlockingApps(null)).values.map(({ id }) => id),
  )
  const spaces = owners.map(({ ownerAccountId, ...space }) => ({
    ...space,
    owner: ownerAccountId,
    blocksApps: blocking.has(space.id),
  }))
  const spaceIdOf = (key: string | null) => spaces.find((space) => space.key === key)?.id ?? ''
  const [first] = spaces
  const recordedPages = first
    ? await Promise.all(
        (await confluence.findPages(first.id, recordedPageTitle)).map(
          async ({ storageBody, ...page }) => ({
            ...page,
            body: storageBody,
            spaceId: first.id,
            owner: recordedPageOwner,
            type: 'page' as const,
            path: (await confluence.readPage(page.id)).url?.replace(fakeSiteUrl, '') ?? null,
            editors: await confluence.listPageEditors(page.id),
          }),
        ),
      )
    : []
  const ownedByMe = (await confluence.findContentOwnedBy(me, null)).values.map(
    ({ id, type, title, spaceKey, path }) => ({
      id,
      type,
      title,
      spaceId: spaceIdOf(spaceKey),
      owner: me,
      path,
      editors: [],
    }),
  )
  return { spaces, pages: [...recordedPages, ...ownedByMe], me }
}
