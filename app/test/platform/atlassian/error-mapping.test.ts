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

const graphAnswering = (recording: Recording) =>
  recordedGraph({ handover_teamsOfUser: recording, handover_teamMembers: recording })

const newWorkItem = {
  projectId: '1',
  typeId: '2',
  summary: 's',
  assigneeAccountId: 'a',
  labels: [],
}
const shared = { name: 'n', description: 'd', projectId: '1' }
const newComponent = { name: 'n', description: 'd', projectKey: 'P', leadAccountId: 'a' }
const newRequest = { serviceDeskId: '1', requestTypeId: '2', summary: 's' }
const newPage = { spaceId: '1', title: 't', storageBody: '<p/>' }

const operations: [string, (recording: Recording) => Promise<unknown>][] = [
  ['Jira permissions', (r) => jiraAdapter(answering(r)).hasGlobalPermission('ADMINISTER')],
  ['Jira users', (r) => jiraAdapter(answering(r)).listUsers(10)],
  ['Jira myself', (r) => jiraAdapter(answering(r)).getMyself()],
  ['Jira software project', (r) => jiraAdapter(answering(r)).findSoftwareProject()],
  ['Jira work item types', (r) => jiraAdapter(answering(r)).listWorkItemTypes('1')],
  ['Jira work item create', (r) => jiraAdapter(answering(r)).createWorkItem(newWorkItem)],
  ['Jira work items reported', (r) => jiraAdapter(answering(r)).listWorkItemsReportedBy('P', 'a')],
  ['Jira work item delete', (r) => jiraAdapter(answering(r)).deleteWorkItem('1')],
  ['Jira filter create', (r) => jiraAdapter(answering(r)).createFilter({ ...shared, jql: 'x' })],
  ['Jira filter search', (r) => jiraAdapter(answering(r)).findFilters('x', 'a')],
  ['Jira filter delete', (r) => jiraAdapter(answering(r)).deleteFilter('1')],
  ['Jira dashboard create', (r) => jiraAdapter(answering(r)).createDashboard(shared)],
  ['Jira dashboard search', (r) => jiraAdapter(answering(r)).findDashboards('x', 'a')],
  ['Jira dashboard delete', (r) => jiraAdapter(answering(r)).deleteDashboard('1')],
  ['Jira component create', (r) => jiraAdapter(answering(r)).createComponent(newComponent)],
  ['Jira components', (r) => jiraAdapter(answering(r)).listComponents('P')],
  ['Jira component delete', (r) => jiraAdapter(answering(r)).deleteComponent('1')],
  ['JSM service desks', (r) => jsmAdapter(answering(r)).listServiceDesks(10)],
  ['JSM request types', (r) => jsmAdapter(answering(r)).listRequestTypes('1')],
  ['JSM required fields', (r) => jsmAdapter(answering(r)).listRequiredFields('1', '2')],
  ['JSM request create', (r) => jsmAdapter(answering(r)).createRequest(newRequest)],
  ['Confluence spaces', (r) => confluenceAdapter(answering(r)).listSpaces(1)],
  ['Confluence pages', (r) => confluenceAdapter(answering(r)).findPages('1', 't')],
  ['Confluence page create', (r) => confluenceAdapter(answering(r)).createPage(newPage)],
  ['Confluence page editors', (r) => confluenceAdapter(answering(r)).listPageEditors('1')],
  ['Jira comment authors', (r) => jiraAdapter(answering(r)).listCommentAuthors('1')],
  ['Jira project lead', (r) => jiraAdapter(answering(r)).getProjectLead('P')],
  ['Jira recent assignees', (r) => jiraAdapter(answering(r)).listRecentAssignees('P', 'a')],
  ['Jira assignable', (r) => jiraAdapter(answering(r)).isAssignable('P', 'a')],
  ['Teamwork Graph teams', (r) => graphAdapter(graphAnswering(r)).listTeamsOf('712020:a')],
  ['Teamwork Graph members', (r) => graphAdapter(graphAnswering(r)).listTeamMembers('team-1')],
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
  [{ status: 400 }, { code: 'REFUSED' }],
  [{ status: 409 }, { code: 'REFUSED' }],
  [{ status: 422 }, { code: 'REFUSED' }],
  [{ status: 418 }, { code: 'UNKNOWN' }],
]

const cases = operations.flatMap(([name, run]) =>
  answers.map(([recording, error]) => ({ name, run, recording, error })),
)

describe('every adapter maps product answers through the one error mapping', () => {
  test.each(cases)('$name: HTTP $recording.status', async ({ run, recording, error }) => {
    await expect(run(recording)).rejects.toMatchObject(error)
  })
})
