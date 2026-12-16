import { describe, expect, test } from 'vitest'
import { jiraAdapter } from '../../../../src/platform/atlassian/jira/jira-adapter'
import { productPath } from '../../../../src/platform/atlassian/product-http'
import { recordedHttp } from '../../../fakes/recorded-http'

const usersPage = (startAt: number) =>
  `GET /rest/api/3/users/search?startAt=${startAt}&maxResults=100`

const users = (from: number, size: number) =>
  Array.from({ length: size }, (_, index) => ({
    accountId: `712020:user-${from + index}`,
    accountType: 'atlassian',
    active: true,
  }))

describe('jira adapter', () => {
  test('pages through users until a short page', async () => {
    const http = recordedHttp({
      [usersPage(0)]: { status: 200, body: users(0, 100) },
      [usersPage(100)]: { status: 200, body: users(100, 7) },
    })

    await expect(jiraAdapter(http).listUsers(1000)).resolves.toHaveLength(107)
    expect(http.calls).toEqual([usersPage(0), usersPage(100)])
  })

  test('stops asking once it has the most users wanted', async () => {
    const http = recordedHttp({ [usersPage(0)]: { status: 200, body: users(0, 100) } })

    await expect(jiraAdapter(http).listUsers(100)).resolves.toHaveLength(100)
    expect(http.calls).toEqual([usersPage(0)])
  })

  test('an account type Jira adds later reads as unknown', async () => {
    const http = recordedHttp({
      [usersPage(0)]: { status: 200, body: [{ accountId: '1', accountType: 'robot' }] },
    })

    await expect(jiraAdapter(http).listUsers(10)).resolves.toEqual([
      { accountId: '1', displayName: '', email: null, accountType: 'unknown', active: false },
    ])
  })

  test('an email Jira hides, or gives as empty, reads as none', async () => {
    const http = recordedHttp({
      [usersPage(0)]: {
        status: 200,
        body: [
          { accountId: '1', accountType: 'atlassian', emailAddress: '' },
          { accountId: '2', accountType: 'atlassian', emailAddress: 'two@example.com' },
        ],
      },
    })

    const users = await jiraAdapter(http).listUsers(10)

    expect(users.map(({ email }) => email)).toEqual([null, 'two@example.com'])
  })

  test('a permission missing from the answer is not held', async () => {
    const http = recordedHttp({
      'GET /rest/api/3/mypermissions?permissions=ADMINISTER': { status: 200, body: {} },
    })

    await expect(jiraAdapter(http).hasGlobalPermission('ADMINISTER')).resolves.toBe(false)
  })

  test('an app’s own permission is asked for by its whole key, sent encoded, and read back by it', async () => {
    const key = 'ari:cloud:ecosystem::extension/app-1/env-1/static/prepare-handovers'
    const http = recordedHttp({
      [`GET /rest/api/3/mypermissions?permissions=${encodeURIComponent(key)}`]: {
        status: 200,
        body: { permissions: { [key]: { havePermission: true } } },
      },
    })

    await expect(jiraAdapter(http).hasGlobalPermission(key)).resolves.toBe(true)
  })
})

describe('jira adapter scan reads', () => {
  const me = '712020:a'
  const assigned = productPath`/rest/api/3/search/jql?jql=${`assignee = "${me}" AND statusCategory != Done ORDER BY key`}&fields=summary&maxResults=${50}`
  const issue = (id: string) => ({ id, key: `PAY-${id}`, fields: { summary: `Item ${id}` } })

  test('a search page hands back Jira’s page token, and the next page sends it', async () => {
    const http = recordedHttp({
      [`GET ${assigned}`]: { status: 200, body: { issues: [issue('1')], nextPageToken: 'n 2' } },
      [`GET ${assigned}&nextPageToken=n%202`]: {
        status: 200,
        body: { issues: [issue('2')], nextPageToken: null, isLast: true },
      },
    })
    const jira = jiraAdapter(http)

    const first = await jira.findOpenWorkItemsAssignedTo(me, null)
    const second = await jira.findOpenWorkItemsAssignedTo(me, first.next)

    expect(first).toEqual({ values: [{ id: '1', key: 'PAY-1', summary: 'Item 1' }], next: 'n 2' })
    expect(second).toEqual({ values: [{ id: '2', key: 'PAY-2', summary: 'Item 2' }], next: null })
  })

  test('a list page that is not the last says where the next one starts', async () => {
    const projects = (startAt: number) =>
      `GET ${productPath`/rest/api/3/project/search?expand=lead&orderBy=key&startAt=${startAt}&maxResults=${50}`}`
    const http = recordedHttp({
      [projects(0)]: {
        status: 200,
        body: {
          isLast: false,
          values: [
            { id: '1', key: 'A', name: 'A' },
            { id: '2', key: 'B', name: 'B' },
          ],
        },
      },
      [projects(2)]: { status: 200, body: { isLast: false, values: [] } },
    })
    const jira = jiraAdapter(http)

    await expect(jira.listProjects(0)).resolves.toMatchObject({ next: 2 })
    await expect(jira.listProjects(2)).resolves.toEqual({ values: [], next: null })
  })

  test('a project, component or release with no lead reads as led by nobody', async () => {
    const http = recordedHttp({
      [`GET ${productPath`/rest/api/3/project/P/version?status=unreleased&expand=driver&startAt=${0}&maxResults=${50}`}`]:
        { status: 200, body: { isLast: true, values: [{ id: 7, name: 'v1' }] } },
    })

    await expect(jiraAdapter(http).listUnreleasedVersions('P', 0)).resolves.toEqual({
      values: [{ id: '7', name: 'v1', leadAccountId: null }],
      next: null,
    })
  })

  test('values put into a search are quoted, so they cannot change it', async () => {
    const http = recordedHttp({})
    const jira = jiraAdapter(http)

    await expect(jira.findOpenRequestsReportedBy(['A"B', 'C\\'], me, null)).rejects.toThrow()

    expect(decodeURIComponent(http.calls[0] ?? '')).toContain('project IN ("A\\"B", "C\\\\")')
  })

  test('only projects whose policy blocks apps are named, and none are asked about for no ids', async () => {
    const path = `GET ${productPath`/rest/api/3/data-policy/project?ids=${'1,2'}`}`
    const http = recordedHttp({
      [path]: {
        status: 200,
        body: {
          projectDataPolicies: [
            { id: 1, dataPolicy: { anyContentBlocked: true } },
            { id: 2, dataPolicy: { anyContentBlocked: false } },
          ],
        },
      },
    })
    const jira = jiraAdapter(http)

    await expect(jira.projectsBlockingApps(['1', '2'])).resolves.toEqual(['1'])
    await expect(jira.projectsBlockingApps([])).resolves.toEqual([])
    expect(http.calls).toEqual([path])
  })

  test('an answer without a page of values is an empty last page', async () => {
    const http = recordedHttp({
      [`GET ${productPath`/rest/api/3/dashboard/search?accountId=${me}&startAt=${0}&maxResults=${50}`}`]:
        { status: 200, body: {} },
      [`GET ${assigned}`]: { status: 200, body: {} },
      'GET /rest/api/3/data-policy': { status: 200, body: {} },
      [`GET ${productPath`/rest/api/3/data-policy/project?ids=${'1'}`}`]: { status: 200, body: {} },
    })
    const jira = jiraAdapter(http)

    await expect(jira.findDashboardsOwnedBy(me, 0)).resolves.toEqual({ values: [], next: null })
    await expect(jira.findOpenWorkItemsAssignedTo(me, null)).resolves.toEqual({
      values: [],
      next: null,
    })
    await expect(jira.anyContentBlocked()).resolves.toBe(false)
    await expect(jira.projectsBlockingApps(['1'])).resolves.toEqual([])
  })
})

describe('jira adapter writes', () => {
  const me = '712020:a'

  test('a work item is created assigned, labelled and in its project and type', async () => {
    const http = recordedHttp({
      'POST /rest/api/3/issue': { status: 201, body: { id: '1', key: 'P-1' } },
    })

    await jiraAdapter(http).createWorkItem({
      projectId: '10000',
      typeId: '10002',
      summary: 'Rotate the key',
      assigneeAccountId: me,
      labels: ['handover-sample'],
    })

    expect(http.sent[0]?.body).toEqual({
      fields: {
        project: { id: '10000' },
        issuetype: { id: '10002' },
        summary: 'Rotate the key',
        assignee: { accountId: me },
        labels: ['handover-sample'],
      },
    })
  })

  test('a filter and a dashboard are shared with their project, and nobody else may edit the dashboard', async () => {
    const http = recordedHttp({
      'POST /rest/api/3/filter': { status: 200, body: { id: 1, name: 'f' } },
      'POST /rest/api/3/dashboard': { status: 200, body: { id: 2, name: 'd' } },
    })
    const jira = jiraAdapter(http)

    await expect(
      jira.createFilter({ name: 'f', description: 'd', jql: 'project = P', projectId: '10000' }),
    ).resolves.toEqual({ id: '1', name: 'f' })
    await expect(
      jira.createDashboard({ name: 'd', description: 'd', projectId: '10000' }),
    ).resolves.toEqual({
      id: '2',
      name: 'd',
    })

    expect(http.sent.map(({ body }) => body)).toEqual([
      {
        name: 'f',
        description: 'd',
        jql: 'project = P',
        sharePermissions: [{ type: 'project', project: { id: '10000' } }],
      },
      {
        name: 'd',
        description: 'd',
        sharePermissions: [{ type: 'project', project: { id: '10000' } }],
        editPermissions: [],
      },
    ])
  })

  test('a component is made with its lead and the project default assignee', async () => {
    const http = recordedHttp({
      'POST /rest/api/3/component': { status: 201, body: { id: '9', name: 'c' } },
    })

    await jiraAdapter(http).createComponent({
      name: 'c',
      description: 'd',
      projectKey: 'PAY',
      leadAccountId: me,
    })

    expect(http.sent[0]?.body).toEqual({
      name: 'c',
      description: 'd',
      project: 'PAY',
      leadAccountId: me,
      assigneeType: 'PROJECT_DEFAULT',
    })
  })

  test('answers without their lists read as empty', async () => {
    const empty = { status: 200, body: {} }
    const http = recordedHttp({
      'GET /rest/api/3/project/search?typeKey=software&action=create&orderBy=key&maxResults=1':
        empty,
      'GET /rest/api/3/issue/createmeta/1/issuetypes?maxResults=50': empty,
      [`GET /rest/api/3/search/jql?jql=${encodeURIComponent('project = "P" AND reporter = "a" ORDER BY created DESC')}&fields=summary,labels&maxResults=100`]:
        { status: 200, body: { issues: [{ id: '1', key: 'P-1' }] } },
      'GET /rest/api/3/filter/search?filterName=x&accountId=a&expand=description&maxResults=50':
        empty,
      'GET /rest/api/3/dashboard/search?dashboardName=x&accountId=a&expand=description&maxResults=50':
        empty,
    })
    const jira = jiraAdapter(http)

    await expect(jira.findSoftwareProject()).resolves.toBeUndefined()
    await expect(jira.listWorkItemTypes('1')).resolves.toEqual([])
    await expect(jira.listWorkItemsReportedBy('P', 'a')).resolves.toEqual([
      { id: '1', key: 'P-1', summary: '', labels: [] },
    ])
    await expect(jira.findFilters('x', 'a')).resolves.toEqual([])
    await expect(jira.findDashboards('x', 'a')).resolves.toEqual([])
  })

  test('a search answer without issues lists none', async () => {
    const jql = encodeURIComponent('project = "P" AND reporter = "a" ORDER BY created DESC')
    const http = recordedHttp({
      [`GET /rest/api/3/search/jql?jql=${jql}&fields=summary,labels&maxResults=100`]: {
        status: 200,
        body: {},
      },
    })

    await expect(jiraAdapter(http).listWorkItemsReportedBy('P', 'a')).resolves.toEqual([])
  })

  test('people missing from a successor answer are left out, and missing lists read as empty', async () => {
    const recent = encodeURIComponent(
      'project = "P" AND assignee IS NOT EMPTY AND assignee != "a" AND updated >= -90d ORDER BY updated DESC',
    )
    const http = recordedHttp({
      'GET /rest/api/3/issue/1/comment?orderBy=-created&maxResults=100': {
        status: 200,
        body: { comments: [{ author: { accountId: 'b' } }, { author: null }, {}] },
      },
      'GET /rest/api/3/issue/2/comment?orderBy=-created&maxResults=100': { status: 200, body: {} },
      [`GET /rest/api/3/search/jql?jql=${recent}&fields=assignee&maxResults=100`]: {
        status: 200,
        body: { issues: [{ fields: { assignee: { accountId: 'c' } } }, { fields: {} }, {}] },
      },
      [`GET /rest/api/3/search/jql?jql=${recent.replace('P', 'Q')}&fields=assignee&maxResults=100`]:
        {
          status: 200,
          body: {},
        },
      'GET /rest/api/3/user/assignable/search?project=P&accountId=a&maxResults=1': {
        status: 200,
        body: [{ accountId: 'someone-else' }],
      },
    })
    const jira = jiraAdapter(http)

    await expect(jira.listCommentAuthors('1')).resolves.toEqual(['b'])
    await expect(jira.listCommentAuthors('2')).resolves.toEqual([])
    await expect(jira.listRecentAssignees('P', 'a')).resolves.toEqual(['c'])
    await expect(jira.listRecentAssignees('Q', 'a')).resolves.toEqual([])
    await expect(jira.isAssignable('P', 'a')).resolves.toBe(false)
  })
})

describe('jira adapter, owners and bulk moves', () => {
  test('a dashboard Jira names in its entity errors was not moved', async () => {
    const http = recordedHttp({
      'PUT /rest/api/3/dashboard/bulk/edit': {
        status: 200,
        body: { entityErrors: { '10060': { errorMessages: ['nope'] } } },
      },
    })

    await expect(jiraAdapter(http).changeDashboardOwner('10060', 'b')).rejects.toMatchObject({
      code: 'REFUSED',
    })
    expect(http.sent[0]?.body).toEqual({
      action: 'changeOwner',
      entityIds: [10060],
      changeOwnerDetails: { newOwner: 'b', autofixName: true },
      extendAdminPermissions: true,
    })
  })

  test('a filter the admin may not override sharing on is not visible', async () => {
    const http = recordedHttp({
      'GET /rest/api/3/filter/1?overrideSharePermissions=true': {
        status: 400,
        body: {
          errorMessages: ['You do not have permissions to use the overrideSharePermissions flag'],
        },
      },
    })

    await expect(jiraAdapter(http).readFilterOwner('1')).rejects.toMatchObject({
      code: 'NOT_VISIBLE',
    })
  })

  test('a bulk task still queued or running is running; work items it failed are named', async () => {
    const http = recordedHttp({
      'GET /rest/api/3/bulk/queue/1': { status: 200, body: { status: 'ENQUEUED' } },
      'GET /rest/api/3/bulk/queue/2': { status: 200, body: { status: 'RUNNING' } },
      'GET /rest/api/3/bulk/queue/3': {
        status: 200,
        body: { status: 'COMPLETE', failedAccessibleIssues: { '10020': ['Not assignable'] } },
      },
      'GET /rest/api/3/bulk/queue/4': { status: 200, body: { status: 'FAILED' } },
    })
    const jira = jiraAdapter(http)

    await expect(jira.readBulkTask('1')).resolves.toEqual({ state: 'running', refused: [] })
    await expect(jira.readBulkTask('2')).resolves.toEqual({ state: 'running', refused: [] })
    await expect(jira.readBulkTask('3')).resolves.toEqual({ state: 'finished', refused: ['10020'] })
    await expect(jira.readBulkTask('4')).resolves.toEqual({ state: 'finished', refused: [] })
  })

  test('work items without an assignee, or missing from the answer, read as unassigned or absent', async () => {
    const http = recordedHttp({
      [`GET ${productPath`/rest/api/3/search/jql?jql=${'id IN (1, 2)'}&fields=assignee&maxResults=${50}`}&reconcileIssues=1&reconcileIssues=2`]:
        { status: 200, body: { issues: [{ id: '1', fields: {} }] } },
    })

    await expect(jiraAdapter(http).readAssignees(['1', '2'])).resolves.toEqual({ '1': null })
  })

  test('a bulk move assigns every work item to one person and notifies as Jira would', async () => {
    const http = recordedHttp({
      'POST /rest/api/3/bulk/issues/fields': { status: 201, body: { taskId: '9' } },
    })

    await expect(jiraAdapter(http).assignWorkItems(['1', '2'], 'b')).resolves.toBe('9')
    expect(http.sent[0]?.body).toEqual({
      selectedActions: ['assignee'],
      selectedIssueIdsOrKeys: ['1', '2'],
      editedFieldsInput: {
        singleSelectClearableUserPickerFields: [{ fieldId: 'assignee', user: { accountId: 'b' } }],
      },
      sendBulkNotification: true,
    })
  })
})
