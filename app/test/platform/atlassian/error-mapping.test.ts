import { describe, expect, test } from 'vitest'
import { confluenceAdapter } from '../../../src/platform/atlassian/confluence/confluence-adapter'
import { graphAdapter } from '../../../src/platform/atlassian/graph/graph-adapter'
import { jiraAdapter } from '../../../src/platform/atlassian/jira/jira-adapter'
import { jsmAdapter } from '../../../src/platform/atlassian/jsm/jsm-adapter'
import type { ProductHttp } from '../../../src/platform/atlassian/product-http'
import { recordedGraph } from '../../fakes/recorded-graph'
import { recordedHttp, type Recording } from '../../fakes/recorded-http'

const answering =
  (recording: Recording): ProductHttp =>
  (request) =>
    recordedHttp({ [`${request.method} ${request.path}`]: recording })(request)

const operations: [string, (recording: Recording) => Promise<unknown>][] = [
  ['Jira permissions', (r) => jiraAdapter(answering(r)).hasGlobalPermission('ADMINISTER')],
  ['Jira users', (r) => jiraAdapter(answering(r)).listUsers(10)],
  ['JSM service desks', (r) => jsmAdapter(answering(r)).listServiceDesks(10)],
  ['Confluence spaces', (r) => confluenceAdapter(answering(r)).listSpaces(1)],
  ['Teamwork Graph teams', (r) => graphAdapter(recordedGraph(r)).countTeamsOfUser('712020:a')],
]

const answers: [Recording, Record<string, unknown>][] = [
  [{ status: 401 }, { code: 'NOT_ALLOWED' }],
  [{ status: 403 }, { code: 'NOT_ALLOWED' }],
  [{ status: 404 }, { code: 'NOT_VISIBLE' }],
  [
    { status: 429, headers: { 'Retry-After': '42' } },
    { code: 'RATE_LIMITED', retryAfterSeconds: 42 },
  ],
  [{ status: 429 }, { code: 'RATE_LIMITED', retryAfterSeconds: undefined }],
  [
    { status: 429, headers: { 'Retry-After': 'Wed, 21 Oct 2026 07:28:00 GMT' } },
    { code: 'RATE_LIMITED', retryAfterSeconds: undefined },
  ],
  [{ status: 500 }, { code: 'PRODUCT_UNAVAILABLE' }],
  [{ status: 502 }, { code: 'PRODUCT_UNAVAILABLE' }],
  [
    { status: 503, headers: { 'Retry-After': '5' } },
    { code: 'PRODUCT_UNAVAILABLE', retryAfterSeconds: 5 },
  ],
  [{ status: 400 }, { code: 'UNKNOWN' }],
]

const cases = operations.flatMap(([name, run]) =>
  answers.map(([recording, error]) => ({ name, run, recording, error })),
)

describe('every adapter maps product answers through the one error mapping', () => {
  test.each(cases)('$name: HTTP $recording.status', async ({ run, recording, error }) => {
    await expect(run(recording)).rejects.toMatchObject(error)
  })
})
