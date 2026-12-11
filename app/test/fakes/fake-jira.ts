import { jiraAdapter } from '../../src/platform/atlassian/jira/jira-adapter'
import type { JiraPort } from '../../src/platform/atlassian/jira/jira-port'
import { recordedHttp, type RecordedHttp, type Recordings } from './recorded-http'

export type FakeJira = JiraPort & { http: RecordedHttp }

export const fakeJira = (recordings: Recordings): FakeJira => {
  const http = recordedHttp(recordings)
  return { ...jiraAdapter(http), http }
}
