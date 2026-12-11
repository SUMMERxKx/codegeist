import { confluenceAdapter } from '../../src/platform/atlassian/confluence/confluence-adapter'
import type {
  ConfluencePage,
  ConfluencePort,
  ConfluenceSpace,
} from '../../src/platform/atlassian/confluence/confluence-port'
import { AppError } from '../../src/shared/errors'
import { failureQueue, type FailureQueue } from './failures'
import { recordedHttp, type Recordings } from './recorded-http'

export type FakePage = ConfluencePage & { spaceId: string; owner: string }

export type ConfluenceState = { spaces: ConfluenceSpace[]; pages: FakePage[]; me: string }

export type FakeConfluence = ConfluencePort &
  FailureQueue<keyof ConfluencePort> & { state: ConfluenceState }

export const recordedPageTitle = 'Runbook: payments'

export const fakeConfluence = (initial: ConfluenceState): FakeConfluence => {
  const state = structuredClone(initial)
  const failures = failureQueue<keyof ConfluencePort>()
  let nextId = 300000
  return {
    failNext: failures.failNext,
    state,
    listSpaces: (limit) =>
      failures.answer('listSpaces', () =>
        state.spaces.slice(0, limit).map((space) => ({ ...space })),
      ),
    findPages: (spaceId, title) =>
      failures.answer('findPages', () =>
        state.pages
          .filter((page) => page.spaceId === spaceId && page.title === title)
          .map(({ id, title: pageTitle }) => ({ id, title: pageTitle })),
      ),
    createPage: (page) =>
      failures.answer('createPage', () => {
        if (!state.spaces.some(({ id }) => id === page.spaceId)) throw new AppError('NOT_VISIBLE')
        nextId += 1
        const created = {
          id: String(nextId),
          title: page.title,
          spaceId: page.spaceId,
          owner: state.me,
        }
        state.pages.push(created)
        return { id: created.id, title: created.title }
      }),
  }
}

export const confluenceStateFrom = async (
  recordings: Recordings,
  limit: number,
  me: string,
): Promise<ConfluenceState> => {
  const confluence = confluenceAdapter(recordedHttp(recordings))
  const spaces = await confluence.listSpaces(limit)
  const [first] = spaces
  const pages = first
    ? (await confluence.findPages(first.id, recordedPageTitle)).map((page) => ({
        ...page,
        spaceId: first.id,
        owner: 'someone-else',
      }))
    : []
  return { spaces, pages, me }
}
