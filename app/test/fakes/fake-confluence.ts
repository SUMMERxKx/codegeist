import { confluenceAdapter } from '../../src/platform/atlassian/confluence/confluence-adapter'
import type { ConfluencePort } from '../../src/platform/atlassian/confluence/confluence-port'
import { recordedHttp, type RecordedHttp, type Recordings } from './recorded-http'

export type FakeConfluence = ConfluencePort & { http: RecordedHttp }

export const fakeConfluence = (recordings: Recordings): FakeConfluence => {
  const http = recordedHttp(recordings)
  return { ...confluenceAdapter(http), http }
}
