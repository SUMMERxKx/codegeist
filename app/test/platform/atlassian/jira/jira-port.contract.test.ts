import { describe, expect, test } from 'vitest'
import { jiraAdapter } from '../../../../src/platform/atlassian/jira/jira-adapter'
import type { JiraPort } from '../../../../src/platform/atlassian/jira/jira-port'
import { productPath } from '../../../../src/platform/atlassian/product-http'
import { fakeJira, jiraStateFrom } from '../../../fakes/fake-jira'
import { expectedError, portFailures } from '../../../fakes/failures'
import { recordedHttp, type HttpFailure } from '../../../fakes/recorded-http'
import site from '../../../recordings/jira/site.json'

type Subject = {
  port: JiraPort
  failNext: (operation: keyof JiraPort, failure: HttpFailure) => void
}

const me = '712020:aaaaaaaa-0000-4000-8000-000000000001'
const filterName = 'Sample: team sprint filter'
const dashboardName = 'Sample: team dashboard'
const reportedByMe = `project = "PAY" AND reporter = "${me}" ORDER BY created DESC`
const someoneElse = '712020:aaaaaaaa-0000-4000-8000-000000000002'
const ana = '712020:aaaaaaaa-0000-4000-8000-000000000003'
const scanSearch = (jql: string) =>
  `GET ${productPath`/rest/api/3/search/jql?jql=${jql}&fields=summary&maxResults=${50}`}`
const firstPage = { startAt: 0, maxResults: 50 }

const newWorkItem = {
  projectId: '10000',
  typeId: '10002',
  summary: 'Payments retry job drops failed webhooks',
  assigneeAccountId: me,
  labels: ['handover-sample'],
}
const shared = { description: 'Made by Handover', projectId: '10000' }
const newComponent = {
  name: 'Sample Payments API',
  description: 'Made by Handover',
  projectKey: 'PAY',
  leadAccountId: me,
}

const routes: Record<keyof JiraPort, string> = {
  readable: 'POST /rest/api/3/issue/bulkfetch',
  hasGlobalPermission: 'GET /rest/api/3/mypermissions?permissions=ADMINISTER',
  hasPermissionOn: 'GET /rest/api/3/mypermissions?issueKey=ITH-5&permissions=SERVICEDESK_AGENT',
  listUsers: 'GET /rest/api/3/users/search?startAt=0&maxResults=100',
  getMyself: 'GET /rest/api/3/myself',
  findSoftwareProject:
    'GET /rest/api/3/project/search?typeKey=software&action=create&orderBy=key&maxResults=1',
  listWorkItemTypes: 'GET /rest/api/3/issue/createmeta/10000/issuetypes?maxResults=50',
  createWorkItem: 'POST /rest/api/3/issue',
  listWorkItemsReportedBy: `GET ${productPath`/rest/api/3/search/jql?jql=${reportedByMe}&fields=summary,labels&maxResults=${100}`}`,
  deleteWorkItem: 'DELETE /rest/api/3/issue/10101',
  createFilter: 'POST /rest/api/3/filter',
  findFilters: `GET ${productPath`/rest/api/3/filter/search?filterName=${filterName}&accountId=${me}&expand=description&maxResults=${50}`}`,
  deleteFilter: 'DELETE /rest/api/3/filter/10200',
  createDashboard: 'POST /rest/api/3/dashboard',
  findDashboards: `GET ${productPath`/rest/api/3/dashboard/search?dashboardName=${dashboardName}&accountId=${me}&expand=description&maxResults=${50}`}`,
  deleteDashboard: 'DELETE /rest/api/3/dashboard/10300',
  createComponent: 'POST /rest/api/3/component',
  listComponents: 'GET /rest/api/3/project/PAY/components',
  deleteComponent: 'DELETE /rest/api/3/component/10400',
  getUser: `GET ${productPath`/rest/api/3/user?accountId=${me}`}`,
  findOpenWorkItemsAssignedTo: scanSearch(
    `assignee = "${me}" AND statusCategory != Done ORDER BY key`,
  ),
  listProjects: `GET ${productPath`/rest/api/3/project/search?expand=lead&orderBy=key&startAt=${0}&maxResults=${50}`}`,
  listComponentLeads: `GET ${productPath`/rest/api/3/project/PAY/component?componentSource=jira&startAt=${firstPage.startAt}&maxResults=${firstPage.maxResults}`}`,
  listUnreleasedVersions: `GET ${productPath`/rest/api/3/project/PAY/version?status=unreleased&expand=driver&startAt=${firstPage.startAt}&maxResults=${firstPage.maxResults}`}`,
  findFiltersOwnedBy: `GET ${productPath`/rest/api/3/filter/search?accountId=${me}&startAt=${0}&maxResults=${50}`}&overrideSharePermissions=true`,
  findDashboardsOwnedBy: `GET ${productPath`/rest/api/3/dashboard/search?accountId=${me}&startAt=${0}&maxResults=${50}`}`,
  findOpenRequestsReportedBy: scanSearch(
    `project IN ("ITH") AND reporter = "${me}" AND statusCategory != Done ORDER BY key`,
  ),
  findRequestsAwaitingApprovalBy: scanSearch(
    `project IN ("ITH") AND approvals = pendingBy("${me}") AND statusCategory != Done ORDER BY key`,
  ),
  anyContentBlocked: 'GET /rest/api/3/data-policy',
  projectsBlockingApps: `GET ${productPath`/rest/api/3/data-policy/project?ids=${'10002,10000'}`}`,
  listCommentAuthors: 'GET /rest/api/3/issue/10020/comment?orderBy=-created&maxResults=100',
  getProjectLead: 'GET /rest/api/3/project/PAY',
  listRecentAssignees: `GET ${productPath`/rest/api/3/search/jql?jql=${`project = "PAY" AND assignee IS NOT EMPTY AND assignee != "${someoneElse}" AND updated >= -90d ORDER BY updated DESC`}&fields=assignee&maxResults=${100}`}`,
  isAssignable: `GET ${productPath`/rest/api/3/user/assignable/search?project=PAY&accountId=${me}&maxResults=${1}`}`,
  changeProjectLead: 'PUT /rest/api/3/project/10000',
  readComponentLead: 'GET /rest/api/3/component/10001',
  changeComponentLead: 'PUT /rest/api/3/component/10001',
  readFilterOwner: 'GET /rest/api/3/filter/10050?overrideSharePermissions=true',
  changeFilterOwner: 'PUT /rest/api/3/filter/10050/owner',
  readDashboardOwner: 'GET /rest/api/3/dashboard/10060',
  changeDashboardOwner: 'PUT /rest/api/3/dashboard/bulk/edit',
  readAssignees: `GET ${productPath`/rest/api/3/search/jql?jql=${'id IN (10020, 10021)'}&fields=assignee&maxResults=${50}`}&reconcileIssues=10020&reconcileIssues=10021`,
  assignWorkItems: 'POST /rest/api/3/bulk/issues/fields',
  readBulkTask: 'GET /rest/api/3/bulk/queue/10641',
}

const call: Record<keyof JiraPort, (port: JiraPort) => Promise<unknown>> = {
  readable: (port) =>
    port.readable(
      ['10020', '10021', '99999'].map((id) => ({ kind: 'issue', id })),
      'all',
    ),
  hasGlobalPermission: (port) => port.hasGlobalPermission('ADMINISTER'),
  hasPermissionOn: (port) => port.hasPermissionOn('ITH-5', 'SERVICEDESK_AGENT'),
  listUsers: (port) => port.listUsers(1000),
  getMyself: (port) => port.getMyself(),
  findSoftwareProject: (port) => port.findSoftwareProject(),
  listWorkItemTypes: (port) => port.listWorkItemTypes('10000'),
  createWorkItem: (port) => port.createWorkItem(newWorkItem),
  listWorkItemsReportedBy: (port) => port.listWorkItemsReportedBy('PAY', me),
  deleteWorkItem: async (port) => port.deleteWorkItem((await port.createWorkItem(newWorkItem)).id),
  createFilter: (port) => port.createFilter({ ...shared, name: filterName, jql: 'project = PAY' }),
  findFilters: (port) => port.findFilters(filterName, me),
  deleteFilter: async (port) =>
    port.deleteFilter((await port.createFilter({ ...shared, name: filterName, jql: 'x' })).id),
  createDashboard: (port) => port.createDashboard({ ...shared, name: dashboardName }),
  findDashboards: (port) => port.findDashboards(dashboardName, me),
  deleteDashboard: async (port) =>
    port.deleteDashboard((await port.createDashboard({ ...shared, name: dashboardName })).id),
  createComponent: (port) => port.createComponent(newComponent),
  listComponents: (port) => port.listComponents('PAY'),
  deleteComponent: async (port) =>
    port.deleteComponent((await port.createComponent(newComponent)).id),
  getUser: (port) => port.getUser(me),
  findOpenWorkItemsAssignedTo: (port) => port.findOpenWorkItemsAssignedTo(me, null),
  listProjects: (port) => port.listProjects(0),
  listComponentLeads: (port) => port.listComponentLeads('PAY', 0),
  listUnreleasedVersions: (port) => port.listUnreleasedVersions('PAY', 0),
  findFiltersOwnedBy: (port) => port.findFiltersOwnedBy(me, 0, 'all'),
  findDashboardsOwnedBy: (port) => port.findDashboardsOwnedBy(me, 0),
  findOpenRequestsReportedBy: (port) => port.findOpenRequestsReportedBy(['ITH'], me, null),
  findRequestsAwaitingApprovalBy: (port) => port.findRequestsAwaitingApprovalBy(['ITH'], me, null),
  anyContentBlocked: (port) => port.anyContentBlocked(),
  projectsBlockingApps: (port) => port.projectsBlockingApps(['10002', '10000']),
  listCommentAuthors: (port) => port.listCommentAuthors('10020'),
  getProjectLead: (port) => port.getProjectLead('PAY'),
  listRecentAssignees: (port) => port.listRecentAssignees('PAY', someoneElse),
  isAssignable: (port) => port.isAssignable('PAY', me),
  changeProjectLead: (port) => port.changeProjectLead('10000', ana),
  readComponentLead: (port) => port.readComponentLead('10001'),
  changeComponentLead: (port) => port.changeComponentLead('10001', ana),
  readFilterOwner: (port) => port.readFilterOwner('10050'),
  changeFilterOwner: (port) => port.changeFilterOwner('10050', ana),
  readDashboardOwner: (port) => port.readDashboardOwner('10060'),
  changeDashboardOwner: (port) => port.changeDashboardOwner('10060', ana),
  readAssignees: (port) => port.readAssignees(['10020', '10021']),
  assignWorkItems: (port) => port.assignWorkItems(['10020', '10021'], ana),
  readBulkTask: async (port) =>
    port.readBulkTask(await port.assignWorkItems(['10020', '10021'], ana)),
}

const subjects: [string, () => Promise<Subject>][] = [
  [
    'adapter over recorded answers',
    () => {
      const http = recordedHttp(site)
      return Promise.resolve({
        port: jiraAdapter(http),
        failNext: (operation, failure) => {
          http.failNext(routes[operation], failure)
        },
      })
    },
  ],
  [
    'stateful fake',
    async () => {
      const fake = fakeJira(await jiraStateFrom(site))
      return { port: fake, failNext: fake.failNext }
    },
  ],
]

describe.each(subjects)('JiraPort contract, %s', (_, make) => {
  test('leaves out work items the caller cannot see, and keeps the rest', async () => {
    const { port } = await make()

    await expect(call.readable(port)).resolves.toEqual(['issue/10020', 'issue/10021'])
  })

  test('says which projects, filters, dashboards, components and releases the caller sees', async () => {
    const { port } = await make()
    const seen = [
      { kind: 'project' as const, id: '10000' },
      { kind: 'filter' as const, id: '10050' },
      { kind: 'dashboard' as const, id: '10060' },
      { kind: 'component' as const, id: '10001', projectKey: 'PAY' },
      { kind: 'version' as const, id: '10070', projectKey: 'PAY' },
    ]

    await expect(
      port.readable([...seen, ...seen.map((ref) => ({ ...ref, id: '99999' }))], 'all'),
    ).resolves.toEqual([
      'project/10000',
      'filter/10050',
      'dashboard/10060',
      'component/10001',
      'version/10070',
    ])
  })

  test('the recorded admin holds Administer Jira', async () => {
    const { port } = await make()

    await expect(port.hasGlobalPermission('ADMINISTER')).resolves.toBe(true)
  })

  test('the recorded admin is an agent on the recorded request', async () => {
    const { port } = await make()

    await expect(port.hasPermissionOn('ITH-5', 'SERVICEDESK_AGENT')).resolves.toBe(true)
  })

  test('lists every recorded user with their type and whether they are active', async () => {
    const { port } = await make()

    const users = await port.listUsers(1000)

    expect(users).toHaveLength(6)
    expect(users.filter((user) => user.active && user.accountType === 'atlassian')).toHaveLength(3)
    expect(users.map((user) => user.accountType)).toEqual(
      expect.arrayContaining(['atlassian', 'app', 'customer']),
    )
  })

  test('returns at most the users asked for', async () => {
    const { port } = await make()

    await expect(port.listUsers(2)).resolves.toHaveLength(2)
  })

  test('says who is calling, by account id and display name', async () => {
    const { port } = await make()

    await expect(port.getMyself()).resolves.toEqual({ accountId: me, displayName: 'Ines Garcia' })
  })

  test('finds the first software project the caller can create in', async () => {
    const { port } = await make()

    await expect(port.findSoftwareProject()).resolves.toEqual({
      id: '10000',
      key: 'PAY',
      name: 'Payments',
    })
  })

  test('lists a project’s work item types with whether each is a subtask', async () => {
    const { port } = await make()

    await expect(port.listWorkItemTypes('10000')).resolves.toEqual([
      { id: '10001', name: 'Epic', subtask: false },
      { id: '10003', name: 'Subtask', subtask: true },
      { id: '10002', name: 'Task', subtask: false },
    ])
  })

  test('creates a work item and answers its id, key and summary', async () => {
    const { port } = await make()

    await expect(port.createWorkItem(newWorkItem)).resolves.toEqual({
      id: expect.any(String) as string,
      key: expect.stringMatching(/^PAY-\d+$/) as string,
      summary: newWorkItem.summary,
    })
  })

  test('lists the work items a person reported in a project, newest first', async () => {
    const { port } = await make()

    await expect(port.listWorkItemsReportedBy('PAY', me)).resolves.toEqual([
      {
        id: '10021',
        key: 'PAY-2',
        summary: 'Card form rejects valid postcodes',
        labels: ['checkout'],
      },
      {
        id: '10020',
        key: 'PAY-1',
        summary: 'Payments retry job drops failed webhooks (old)',
        labels: [],
      },
    ])
  })

  test.each([
    ['filter', (port: JiraPort) => port.createFilter({ ...shared, name: filterName, jql: 'x' })],
    ['dashboard', (port: JiraPort) => port.createDashboard({ ...shared, name: dashboardName })],
    ['component', (port: JiraPort) => port.createComponent(newComponent)],
  ])('creates a %s and answers its id and name', async (_kind, create) => {
    const { port } = await make()

    await expect(create(port)).resolves.toEqual({
      id: expect.any(String) as string,
      name: expect.stringMatching(/^Sample/) as string,
    })
  })

  test('finds filters and dashboards by name and owner, partly matching like Jira does', async () => {
    const { port } = await make()

    await expect(port.findFilters(filterName, me)).resolves.toEqual([
      {
        id: '10050',
        name: 'Sample: team sprint filter (copy)',
        description: 'Copied by hand',
      },
    ])
    await expect(port.findDashboards(dashboardName, me)).resolves.toEqual([
      { id: '10060', name: 'Sample: team dashboard v1', description: '' },
    ])
  })

  test('lists a project’s components', async () => {
    const { port } = await make()

    await expect(port.listComponents('PAY')).resolves.toEqual([
      { id: '10001', name: 'Billing', description: '' },
    ])
  })

  test('reads one person, deactivated or not, with their name', async () => {
    const { port } = await make()

    await expect(port.getUser(me)).resolves.toEqual({
      accountId: me,
      displayName: 'Ines Garcia',
      email: 'ines@example.com',
      accountType: 'atlassian',
      active: true,
    })
  })

  test('finds the open work items assigned to a person, one page at a time', async () => {
    const { port } = await make()

    await expect(port.findOpenWorkItemsAssignedTo(me, null)).resolves.toEqual({
      values: [
        { id: '10020', key: 'PAY-1', summary: 'Payments retry job drops failed webhooks (old)' },
        { id: '10021', key: 'PAY-2', summary: 'Card form rejects valid postcodes' },
      ],
      next: null,
    })
  })

  test('lists projects with their lead, in key order', async () => {
    const { port } = await make()

    await expect(port.listProjects(0)).resolves.toEqual({
      values: [
        { id: '10002', key: 'ITH', name: 'IT Help', leadAccountId: someoneElse },
        { id: '10000', key: 'PAY', name: 'Payments', leadAccountId: someoneElse },
      ],
      next: null,
    })
  })

  test('lists a project’s component leads and release drivers', async () => {
    const { port } = await make()

    await expect(port.listComponentLeads('PAY', 0)).resolves.toEqual({
      values: [{ id: '10001', name: 'Billing', leadAccountId: someoneElse }],
      next: null,
    })
    await expect(port.listUnreleasedVersions('PAY', 0)).resolves.toEqual({
      values: [{ id: '10070', name: 'Payments 2026.12', leadAccountId: someoneElse }],
      next: null,
    })
  })

  test('finds the filters and dashboards a person owns', async () => {
    const { port } = await make()

    await expect(port.findFiltersOwnedBy(me, 0, 'all')).resolves.toEqual({
      values: [{ id: '10050', name: 'Sample: team sprint filter (copy)' }],
      next: null,
    })
    await expect(port.findDashboardsOwnedBy(me, 0)).resolves.toEqual({
      values: [{ id: '10060', name: 'Sample: team dashboard v1' }],
      next: null,
    })
  })

  test('finds open requests a person raised, and requests naming them as approver', async () => {
    const { port } = await make()

    await expect(port.findOpenRequestsReportedBy(['ITH'], me, null)).resolves.toEqual({
      values: [{ id: '10500', key: 'ITH-5', summary: 'Laptop for a new starter' }],
      next: null,
    })
    await expect(port.findRequestsAwaitingApprovalBy(['ITH'], me, null)).resolves.toEqual({
      values: [
        { id: '10501', key: 'ITH-6', summary: 'Access to the payments dashboard' },
        { id: '10502', key: 'ITH-7', summary: 'New vendor for card payments' },
      ],
      next: null,
    })
  })

  test('says whether any data policy blocks apps, and which projects', async () => {
    const { port } = await make()

    await expect(port.anyContentBlocked()).resolves.toBe(false)
    await expect(port.projectsBlockingApps(['10002', '10000'])).resolves.toEqual([])
  })

  test('lists who wrote each comment on a work item, newest first', async () => {
    const { port } = await make()

    await expect(port.listCommentAuthors('10020')).resolves.toEqual([someoneElse, ana, someoneElse])
    await expect(port.listCommentAuthors('10021')).resolves.toEqual([])
  })

  test('reads a project’s lead', async () => {
    const { port } = await make()

    await expect(port.getProjectLead('PAY')).resolves.toBe(someoneElse)
  })

  test('lists who else was assigned work updated in a project lately, most recent first', async () => {
    const { port } = await make()

    await expect(port.listRecentAssignees('PAY', someoneElse)).resolves.toEqual([me, me])
  })

  test('reads the live lead of a component and owner of a filter and a dashboard', async () => {
    const { port } = await make()

    await expect(port.readComponentLead('10001')).resolves.toBe(
      '712020:aaaaaaaa-0000-4000-8000-000000000002',
    )
    await expect(port.readFilterOwner('10050')).resolves.toBe(me)
    await expect(port.readDashboardOwner('10060')).resolves.toBe(me)
  })

  test('changes a project lead, component lead, filter owner and dashboard owner', async () => {
    const { port } = await make()

    await expect(port.changeProjectLead('10000', ana)).resolves.toBeUndefined()
    await expect(port.changeComponentLead('10001', ana)).resolves.toBeUndefined()
    await expect(port.changeFilterOwner('10050', ana)).resolves.toBeUndefined()
    await expect(port.changeDashboardOwner('10060', ana)).resolves.toBeUndefined()
  })

  test('reads who each work item is assigned to, asking Jira to reconcile them', async () => {
    const { port } = await make()

    await expect(port.readAssignees(['10020', '10021'])).resolves.toEqual({
      '10020': me,
      '10021': me,
    })
    await expect(port.readAssignees([])).resolves.toEqual({})
  })

  test('moves work items as one bulk task and reads how it ended', async () => {
    const { port } = await make()

    const task = await port.assignWorkItems(['10020', '10021'], ana)

    expect(task).toMatch(/^\d+$/)
    await expect(port.readBulkTask(task)).resolves.toEqual({ state: 'finished', refused: [] })
  })

  test('says whether a person can be assigned work in a project', async () => {
    const { port } = await make()

    await expect(port.isAssignable('PAY', me)).resolves.toBe(true)
  })

  test.each(['deleteWorkItem', 'deleteFilter', 'deleteDashboard', 'deleteComponent'] as const)(
    '%s deletes what was just created',
    async (operation) => {
      const { port } = await make()

      await expect(call[operation](port)).resolves.toBeUndefined()
    },
  )

  const cases = (Object.keys(call) as (keyof JiraPort)[]).flatMap((operation) =>
    portFailures.map((failure): [keyof JiraPort, HttpFailure] => [operation, failure]),
  )

  // Jira answers 400 to a filter read it cannot show the caller, which both read as not visible.
  const expectedFor = (operation: keyof JiraPort, failure: HttpFailure) =>
    operation === 'readFilterOwner' && failure === 'refused'
      ? { code: 'NOT_VISIBLE' }
      : expectedError(failure)

  test.each(cases)('%s fails with %s like the product does', async (operation, failure) => {
    const { port, failNext } = await make()
    failNext(operation, failure)

    await expect(call[operation](port)).rejects.toMatchObject(expectedFor(operation, failure))
  })
})

describe('Jira fake keeps state', () => {
  const site2 = () => jiraStateFrom(site)

  test('owner and lead changes are read back', async () => {
    const jira = fakeJira(await site2())

    await jira.changeProjectLead('PAY', ana)
    await jira.changeComponentLead('10001', ana)
    await jira.changeFilterOwner('10050', ana)
    await jira.changeDashboardOwner('10060', ana)

    await expect(jira.getProjectLead('10000')).resolves.toBe(ana)
    await expect(jira.readComponentLead('10001')).resolves.toBe(ana)
    await expect(jira.readFilterOwner('10050')).resolves.toBe(ana)
    await expect(jira.readDashboardOwner('10060')).resolves.toBe(ana)
  })

  test('Jira refuses a lead or owner it does not know as a person, as it does with 400', async () => {
    const jira = fakeJira(await site2())
    const tom = '712020:aaaaaaaa-0000-4000-8000-000000000004'

    await expect(jira.changeProjectLead('PAY', tom)).rejects.toMatchObject({ code: 'REFUSED' })
    await expect(jira.changeComponentLead('10001', tom)).rejects.toMatchObject({ code: 'REFUSED' })
    await expect(jira.changeDashboardOwner('10060', tom)).rejects.toMatchObject({ code: 'REFUSED' })
    await expect(jira.changeDashboardOwner('404', ana)).rejects.toMatchObject({ code: 'REFUSED' })
    await expect(jira.changeFilterOwner('10050', tom)).rejects.toMatchObject({
      code: 'NOT_VISIBLE',
    })
  })

  test('a filter cannot go to someone who owns one with the same name', async () => {
    const state = await site2()
    const jira = fakeJira({
      ...state,
      filters: [
        ...state.filters,
        { id: '2', name: 'SAMPLE: TEAM SPRINT FILTER (COPY)', owner: ana, projectId: null },
      ],
    })

    await expect(jira.changeFilterOwner('10050', ana)).rejects.toMatchObject({ code: 'REFUSED' })
  })

  test('a private dashboard is left out of search and cannot be read, as Gate A found', async () => {
    const state = await site2()
    const jira = fakeJira({
      ...state,
      dashboards: state.dashboards.map((dashboard) => ({ ...dashboard, private: true })),
    })

    await expect(jira.findDashboardsOwnedBy(me, 0)).resolves.toMatchObject({ values: [] })
    await expect(jira.findDashboards(dashboardName, me)).resolves.toEqual([])
    await expect(jira.readDashboardOwner('10060')).rejects.toMatchObject({ code: 'NOT_VISIBLE' })
  })

  test('a bulk move runs as a task, then assigns those Jira allows and names the rest', async () => {
    const state = await site2()
    const jira = fakeJira({
      ...state,
      projects: state.projects.map((project) => ({ ...project, unassignable: [ana] })),
    })
    jira.bulk.runningPolls = 1
    const sam = '712020:aaaaaaaa-0000-4000-8000-000000000002'

    const refusedTask = await jira.assignWorkItems(['10020'], ana)
    const task = await jira.assignWorkItems(['10021'], sam)

    await expect(jira.readBulkTask(task)).resolves.toEqual({ state: 'running', refused: [] })
    await expect(jira.readBulkTask(task)).resolves.toEqual({ state: 'finished', refused: [] })
    await expect(jira.readBulkTask(task)).resolves.toEqual({ state: 'finished', refused: [] })
    await jira.readBulkTask(refusedTask)
    await expect(jira.readBulkTask(refusedTask)).resolves.toEqual({
      state: 'finished',
      refused: ['10020'],
    })
    await expect(jira.readAssignees(['10020', '10021'])).resolves.toEqual({
      '10020': me,
      '10021': sam,
    })
    await expect(jira.readBulkTask('404')).rejects.toMatchObject({ code: 'NOT_VISIBLE' })
  })

  test('work items in archived projects are not returned, as search leaves them out', async () => {
    const state = await site2()
    const jira = fakeJira({
      ...state,
      projects: state.projects.map((project) => ({ ...project, archived: true })),
    })

    await expect(jira.readAssignees(['10020'])).resolves.toEqual({})
  })

  test('only active people who are not barred from a project can be assigned there', async () => {
    const state = await jiraStateFrom(site)
    const jira = fakeJira({
      ...state,
      projects: state.projects.map((p) => (p.key === 'PAY' ? { ...p, unassignable: [ana] } : p)),
    })

    await expect(jira.isAssignable('PAY', ana)).resolves.toBe(false)
    await expect(
      jira.isAssignable('PAY', '712020:aaaaaaaa-0000-4000-8000-000000000004'),
    ).resolves.toBe(false)
    await expect(
      jira.isAssignable('PAY', '557058:bbbbbbbb-0000-4000-8000-000000000001'),
    ).resolves.toBe(false)
    await expect(jira.isAssignable('PAY', 'nobody')).resolves.toBe(false)
    await expect(jira.isAssignable('NOPE', me)).rejects.toMatchObject({ code: 'NOT_VISIBLE' })
  })

  test('work updated more than 90 days ago, or unassigned, names nobody as active', async () => {
    const state = await jiraStateFrom(site)
    const jira = fakeJira({
      ...state,
      workItems: state.workItems.map((item, index) =>
        index === 0 ? { ...item, daysSinceUpdate: 91 } : { ...item, assignee: null },
      ),
    })

    await expect(jira.listRecentAssignees('PAY', someoneElse)).resolves.toEqual([])
  })

  test('comments on a work item that is not there are not visible', async () => {
    const jira = fakeJira(await jiraStateFrom(site))

    await expect(jira.listCommentAuthors('404')).rejects.toMatchObject({ code: 'NOT_VISIBLE' })
  })

  test('a created work item is listed for its reporter until it is deleted', async () => {
    const jira = fakeJira(await jiraStateFrom(site))

    const created = await jira.createWorkItem(newWorkItem)
    expect((await jira.listWorkItemsReportedBy('PAY', me))[0]).toEqual({
      ...created,
      labels: newWorkItem.labels,
    })
    await jira.deleteWorkItem(created.id)

    expect(await jira.listWorkItemsReportedBy('PAY', me)).not.toContainEqual(
      expect.objectContaining({ id: created.id }),
    )
  })

  test('deleting something that is not there is not visible, as in Jira', async () => {
    const jira = fakeJira(await jiraStateFrom(site))

    await expect(jira.deleteFilter('404')).rejects.toMatchObject({ code: 'NOT_VISIBLE' })
  })

  test('creating in a project the caller cannot see is not visible', async () => {
    const jira = fakeJira(await jiraStateFrom(site))

    await expect(jira.createWorkItem({ ...newWorkItem, projectId: '999' })).rejects.toMatchObject({
      code: 'NOT_VISIBLE',
    })
    await expect(
      jira.createFilter({ ...shared, projectId: '999', name: 'x', jql: 'x' }),
    ).rejects.toMatchObject({
      code: 'NOT_VISIBLE',
    })
    await expect(
      jira.createDashboard({ ...shared, projectId: '999', name: 'x' }),
    ).rejects.toMatchObject({
      code: 'NOT_VISIBLE',
    })
  })

  test('a site without a software project finds none', async () => {
    const state = await jiraStateFrom(site)
    const jira = fakeJira({
      ...state,
      projects: state.projects.map((p) => ({ ...p, software: false })),
    })

    await expect(jira.findSoftwareProject()).resolves.toBeUndefined()
    await expect(jira.listWorkItemTypes('10000')).resolves.toEqual([
      { id: '10001', name: 'Epic', subtask: false },
      { id: '10003', name: 'Subtask', subtask: true },
      { id: '10002', name: 'Task', subtask: false },
    ])
    await expect(jira.listWorkItemTypes('404')).resolves.toEqual([])
  })
})
