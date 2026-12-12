import { describe, expect, test } from 'vitest'
import { jsmAdapter } from '../../../../src/platform/atlassian/jsm/jsm-adapter'
import { recordedHttp } from '../../../fakes/recorded-http'

const page = (start: number) => `GET /rest/servicedeskapi/servicedesk?start=${start}&limit=50`

const desks = (from: number, size: number) =>
  Array.from({ length: size }, (_, index) => ({
    id: String(from + index),
    projectKey: `P${from + index}`,
    projectName: `Project ${from + index}`,
  }))

describe('jsm adapter', () => {
  test('pages until Jira says it is the last page', async () => {
    const http = recordedHttp({
      [page(0)]: { status: 200, body: { isLastPage: false, values: desks(0, 50) } },
      [page(50)]: { status: 200, body: { isLastPage: true, values: desks(50, 2) } },
    })

    await expect(jsmAdapter(http).listServiceDesks(100)).resolves.toHaveLength(52)
  })

  test('an empty page ends paging even when Jira says more may follow', async () => {
    const http = recordedHttp({ [page(0)]: { status: 200, body: { isLastPage: false } } })

    await expect(jsmAdapter(http).listServiceDesks(100)).resolves.toEqual([])
    expect(http.calls).toEqual([page(0)])
  })
})

describe('jsm adapter, requests', () => {
  test('a request type can be raised only if the caller may, it is on the portal and it is open', async () => {
    const types = [
      { id: '1', name: 'Open', canCreateRequest: true, groupIds: ['1'], restrictionStatus: 'open' },
      { id: '2', name: 'Older answer, no flags' },
      { id: '3', name: 'Not for you', canCreateRequest: false, groupIds: ['1'] },
      { id: '4', name: 'Hidden from the portal', groupIds: [] },
      { id: '5', name: 'Restricted', groupIds: ['1'], restrictionStatus: 'restricted' },
    ]
    const jsm = jsmAdapter(
      recordedHttp({
        'GET /rest/servicedeskapi/servicedesk/1/requesttype?limit=50': {
          status: 200,
          body: { values: types },
        },
      }),
    )

    const raisable = (await jsm.listRequestTypes('1')).map((type) => [type.name, type.raisable])

    expect(raisable).toEqual([
      ['Open', true],
      ['Older answer, no flags', true],
      ['Not for you', false],
      ['Hidden from the portal', false],
      ['Restricted', false],
    ])
  })

  test('a request is raised with only its summary', async () => {
    const http = recordedHttp({
      'POST /rest/servicedeskapi/request': {
        status: 201,
        body: { issueId: '7', issueKey: 'ITH-7' },
      },
    })

    await jsmAdapter(http).createRequest({ serviceDeskId: '1', requestTypeId: '12', summary: 's' })

    expect(http.sent[0]?.body).toEqual({
      serviceDeskId: '1',
      requestTypeId: '12',
      requestFieldValues: { summary: 's' },
    })
  })

  test('answers without their lists read as empty', async () => {
    const http = recordedHttp({
      'GET /rest/servicedeskapi/servicedesk/1/requesttype?limit=50': { status: 200, body: {} },
      'GET /rest/servicedeskapi/servicedesk/1/requesttype/2/field': { status: 200, body: {} },
    })

    await expect(jsmAdapter(http).listRequestTypes('1')).resolves.toEqual([])
    await expect(jsmAdapter(http).listRequiredFields('1', '2')).resolves.toEqual([])
  })
})

describe('jsm adapter, approvals', () => {
  test('approvals or approvers missing parts wait on nobody, and each person is named once', async () => {
    const http = recordedHttp({
      'GET /rest/servicedeskapi/request/R-1/approval?limit=50': {
        status: 200,
        body: {
          values: [
            { finalDecision: 'pending' },
            {
              finalDecision: 'pending',
              approvers: [
                { approverDecision: 'pending' },
                { approver: { accountId: 'a' }, approverDecision: 'pending' },
              ],
            },
            {
              finalDecision: 'pending',
              approvers: [{ approver: { accountId: 'a' }, approverDecision: 'pending' }],
            },
          ],
        },
      },
      'GET /rest/servicedeskapi/request/R-2/approval?limit=50': { status: 200, body: {} },
    })
    const jsm = jsmAdapter(http)

    await expect(jsm.approversWaiting('R-1')).resolves.toEqual(['a'])
    await expect(jsm.approversWaiting('R-2')).resolves.toEqual([])
  })
})

describe('jsm adapter, internal comments', () => {
  const comments = (start: number) =>
    `GET /rest/servicedeskapi/request/R-1/comment?public=false&internal=true&start=${start}&limit=50`

  test('reads internal comments page by page until Jira says it is the last page', async () => {
    const http = recordedHttp({
      [comments(0)]: {
        status: 200,
        body: { isLastPage: false, values: [{ body: 'one' }, {}, { body: 'two' }] },
      },
      [comments(50)]: { status: 200, body: { isLastPage: true, values: [{ body: 'three' }] } },
    })

    await expect(jsmAdapter(http).listInternalComments('R-1')).resolves.toEqual([
      'one',
      'two',
      'three',
    ])
  })

  test('reads at most ten pages, and stops at an empty page', async () => {
    const full = { status: 200, body: { isLastPage: false, values: [{ body: 'x' }] } }
    const many = Object.fromEntries(
      Array.from({ length: 10 }, (_, page) => [comments(page * 50), full]),
    )
    const http = recordedHttp(many)

    await expect(jsmAdapter(http).listInternalComments('R-1')).resolves.toHaveLength(10)
    expect(http.calls).toHaveLength(10)

    const empty = recordedHttp({ [comments(0)]: { status: 200, body: { isLastPage: false } } })
    await expect(jsmAdapter(empty).listInternalComments('R-1')).resolves.toEqual([])
  })

  test('a comment is always posted as internal, never public', async () => {
    const http = recordedHttp({
      'POST /rest/servicedeskapi/request/R-1/comment': { status: 201, body: { id: '1' } },
    })

    await jsmAdapter(http).addInternalComment('R-1', 'The page: https://x')

    expect(http.sent[0]?.body).toEqual({ body: 'The page: https://x', public: false })
  })
})
