import { confluenceAdapter } from '../../src/platform/atlassian/confluence/confluence-adapter'
import type {
  ConfluencePort,
  ConfluenceSpace,
} from '../../src/platform/atlassian/confluence/confluence-port'
import { failureQueue, type FailureQueue } from './failures'
import { recordedHttp, type Recordings } from './recorded-http'

export type ConfluenceState = { spaces: ConfluenceSpace[] }

export type FakeConfluence = ConfluencePort &
  FailureQueue<keyof ConfluencePort> & { state: ConfluenceState }

export const fakeConfluence = (initial: ConfluenceState): FakeConfluence => {
  const state = structuredClone(initial)
  const failures = failureQueue<keyof ConfluencePort>()
  return {
    failNext: failures.failNext,
    state,
    listSpaces: (limit) =>
      failures.answer('listSpaces', () =>
        state.spaces.slice(0, limit).map((space) => ({ ...space })),
      ),
  }
}

export const confluenceStateFrom = async (
  recordings: Recordings,
  limit: number,
): Promise<ConfluenceState> => ({
  spaces: await confluenceAdapter(recordedHttp(recordings)).listSpaces(limit),
})
