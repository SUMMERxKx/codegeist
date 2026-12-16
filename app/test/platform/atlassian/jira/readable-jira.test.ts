import { describe, expect, test } from 'vitest'
import type { JiraReadRef } from '../../../../src/platform/atlassian/jira/jira-port'
import { dashboardPages, readableJira } from '../../../../src/platform/atlassian/jira/readable-jira'
import { recordedHttp, type Recordings } from '../../../fakes/recorded-http'

const idsPage = (ids: string[], isLast = true) => ({
  status: 200,
  body: { isLast, values: ids.map((id) => ({ id })) },
})

const numbered = (count: number, from = 0) =>
  Array.from({ length: count }, (_, index) => String(from + index))

const refs = (kind: JiraReadRef['kind'], ids: string[], projectKey?: string): JiraReadRef[] =>
  ids.map((id) => ({ kind, id, ...(projectKey === undefined ? {} : { projectKey }) }))

const asked = async (recordings: Recordings, wanted: JiraReadRef[]) => {
  const http = recordedHttp(recordings)
  const found = await readableJira(http, wanted, 'visible')
  return { http, found }
}

const dashboardsAt = (startAt: number) =>
  `GET /rest/api/3/dashboard/search?orderBy=name&startAt=${startAt}&maxResults=100`

describe('what the caller sees in Jira now', () => {
  test('asks for a page of work items in one call that never fails for one it hides', async () => {
    const { http, found } = await asked(
      { 'POST /rest/api/3/issue/bulkfetch': { status: 200, body: { issues: [{ id: '1' }] } } },
      refs('issue', ['1', '2', '2']),
    )

    expect(found).toEqual(['issue/1'])
    expect(http.sent).toEqual([
      {
        method: 'POST',
        path: '/rest/api/3/issue/bulkfetch',
        body: { issueIdsOrKeys: ['1', '2'], fields: ['created'] },
      },
    ])
  })

  test('a work item Jira failed to read is not taken as hidden', async () => {
    await expect(
      asked(
        {
          'POST /rest/api/3/issue/bulkfetch': {
            status: 200,
            body: { issues: [], issueErrors: [{ id: '1', errorMessage: 'Try again' }] },
          },
        },
        refs('issue', ['1']),
      ),
    ).rejects.toMatchObject({ code: 'PRODUCT_UNAVAILABLE' })
  })

  test('an answer without issues shows none', async () => {
    const { found } = await asked(
      { 'POST /rest/api/3/issue/bulkfetch': { status: 200, body: {} } },
      refs('issue', ['1']),
    )

    expect(found).toEqual([])
  })

  test('projects are asked for 50 at a time, the most Jira takes', async () => {
    const ids = numbered(60, 100)
    const query = (batch: string[]) =>
      `GET /rest/api/3/project/search?${batch.map((id) => `id=${id}`).join('&')}&startAt=0&maxResults=100`

    const { found } = await asked(
      {
        [query(ids.slice(0, 50))]: idsPage(ids.slice(0, 50)),
        [query(ids.slice(50))]: idsPage(ids.slice(50, 59)),
      },
      refs('project', ids),
    )

    expect(found).toEqual(ids.slice(0, 59).map((id) => `project/${id}`))
  })

  test('only an admin’s filter search asks past sharing', async () => {
    const path = 'GET /rest/api/3/filter/search?id=7'
    const http = recordedHttp({
      [`${path}&startAt=0&maxResults=100`]: idsPage([]),
      [`${path}&overrideSharePermissions=true&startAt=0&maxResults=100`]: idsPage(['7']),
    })

    await expect(readableJira(http, refs('filter', ['7']), 'visible')).resolves.toEqual([])
    await expect(readableJira(http, refs('filter', ['7']), 'all')).resolves.toEqual(['filter/7'])
  })

  test('a project closed to the caller hides its own components and releases, not the others', async () => {
    const { found } = await asked(
      {
        'GET /rest/api/3/project/PAY/component?componentSource=jira&startAt=0&maxResults=100':
          idsPage(['1']),
        'GET /rest/api/3/project/GONE/component?componentSource=jira&startAt=0&maxResults=100': {
          status: 404,
        },
        'GET /rest/api/3/project/GONE/version?orderBy=sequence&startAt=0&maxResults=100': {
          status: 403,
        },
      },
      [
        ...refs('component', ['1'], 'PAY'),
        ...refs('component', ['2'], 'GONE'),
        ...refs('component', ['3']),
        ...refs('version', ['4'], 'GONE'),
      ],
    )

    expect(found).toEqual(['component/1'])
  })

  test('an outage in one project fails the check', async () => {
    await expect(
      asked(
        {
          'GET /rest/api/3/project/PAY/component?componentSource=jira&startAt=0&maxResults=100': {
            status: 503,
          },
        },
        refs('component', ['1'], 'PAY'),
      ),
    ).rejects.toMatchObject({ code: 'PRODUCT_UNAVAILABLE' })
  })

  test('dashboards are searched a page at a time, stopping once all are found', async () => {
    const { http, found } = await asked(
      {
        [dashboardsAt(0)]: idsPage(['1', '2'], false),
        [dashboardsAt(2)]: idsPage(['3'], false),
      },
      refs('dashboard', ['1', '3']),
    )

    expect(found).toEqual(['dashboard/1', 'dashboard/3'])
    expect(http.calls).toEqual([dashboardsAt(0), dashboardsAt(2)])
  })

  test('on a site with many dashboards, the few left are asked for one by one', async () => {
    const pages = Object.fromEntries(
      numbered(dashboardPages).map((page) => [
        dashboardsAt(Number(page) * 100),
        idsPage(numbered(100, 1000 + Number(page) * 100), false),
      ]),
    )

    const { http, found } = await asked(
      {
        ...pages,
        'GET /rest/api/3/dashboard/9001': { status: 200, body: { id: '9001' } },
        'GET /rest/api/3/dashboard/9002': { status: 404 },
      },
      refs('dashboard', ['1000', '9001', '9002']),
    )

    expect(found).toEqual(['dashboard/1000', 'dashboard/9001'])
    expect(http.calls).toHaveLength(dashboardPages + 2)
  })

  test('a page with nothing in it ends the search', async () => {
    const { found } = await asked(
      { [dashboardsAt(0)]: { status: 200, body: { isLast: false } } },
      refs('dashboard', ['1']),
    )

    expect(found).toEqual([])
  })
})
