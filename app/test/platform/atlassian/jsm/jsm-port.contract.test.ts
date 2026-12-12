import { describe, expect, test } from 'vitest'
import { jsmAdapter } from '../../../../src/platform/atlassian/jsm/jsm-adapter'
import type { JsmPort } from '../../../../src/platform/atlassian/jsm/jsm-port'
import { fakeJira, jiraStateFrom } from '../../../fakes/fake-jira'
import { fakeJsm, jsmStateFrom } from '../../../fakes/fake-jsm'
import { expectedError, portFailures } from '../../../fakes/failures'
import { recordedHttp, type HttpFailure } from '../../../fakes/recorded-http'
import jiraSite from '../../../recordings/jira/site.json'
import site from '../../../recordings/jsm/site.json'

type Subject = {
  port: JsmPort
  failNext: (operation: keyof JsmPort, failure: HttpFailure) => void
}

const routes: Record<keyof JsmPort, string> = {
  listServiceDesks: 'GET /rest/servicedeskapi/servicedesk?start=0&limit=50',
  listRequestTypes: 'GET /rest/servicedeskapi/servicedesk/1/requesttype?limit=50',
  listRequiredFields: 'GET /rest/servicedeskapi/servicedesk/1/requesttype/12/field',
  createRequest: 'POST /rest/servicedeskapi/request',
  approversWaiting: 'GET /rest/servicedeskapi/request/ITH-6/approval?limit=50',
  readRequest: 'GET /rest/servicedeskapi/request/ITH-5',
  listInternalComments:
    'GET /rest/servicedeskapi/request/ITH-5/comment?public=false&internal=true&start=0&limit=50',
  addInternalComment: 'POST /rest/servicedeskapi/request/ITH-5/comment',
}

const me = '712020:aaaaaaaa-0000-4000-8000-000000000001'

const newRequest = { serviceDeskId: '1', requestTypeId: '12', summary: 'Offboarding: Ines Garcia' }

const pageNote = 'Handover page for HO-3: https://example.atlassian.net/wiki/x/AbCd'

const call: Record<keyof JsmPort, (port: JsmPort) => Promise<unknown>> = {
  listServiceDesks: (port) => port.listServiceDesks(100),
  listRequestTypes: (port) => port.listRequestTypes('1'),
  listRequiredFields: (port) => port.listRequiredFields('1', '12'),
  createRequest: (port) => port.createRequest(newRequest),
  approversWaiting: (port) => port.approversWaiting('ITH-6'),
  readRequest: (port) => port.readRequest('ITH-5'),
  listInternalComments: (port) => port.listInternalComments('ITH-5'),
  addInternalComment: (port) => port.addInternalComment('ITH-5', pageNote),
}

const fakeSite = async () => {
  const jira = fakeJira(await jiraStateFrom(jiraSite))
  return { jira, jsm: fakeJsm(await jsmStateFrom(site), jira) }
}

const subjects: [string, () => Promise<Subject>][] = [
  [
    'adapter over recorded answers',
    () => {
      const http = recordedHttp(site)
      return Promise.resolve({
        port: jsmAdapter(http),
        failNext: (operation, failure) => {
          http.failNext(routes[operation], failure)
        },
      })
    },
  ],
  [
    'stateful fake',
    async () => {
      const { jsm } = await fakeSite()
      return { port: jsm, failNext: jsm.failNext }
    },
  ],
]

describe.each(subjects)('JsmPort contract, %s', (_, make) => {
  test('lists service desks with their project key and name', async () => {
    const { port } = await make()

    await expect(port.listServiceDesks(100)).resolves.toEqual([
      { id: '1', projectKey: 'ITH', projectName: 'IT Help' },
    ])
  })

  test('returns at most the service desks asked for', async () => {
    const { port } = await make()

    await expect(port.listServiceDesks(0)).resolves.toEqual([])
  })

  test('names only approvers whose answer a pending approval still waits for', async () => {
    const { port } = await make()

    await expect(port.approversWaiting('ITH-6')).resolves.toEqual([me])
    await expect(port.approversWaiting('ITH-7')).resolves.toEqual([
      '712020:aaaaaaaa-0000-4000-8000-000000000003',
    ])
  })

  test('lists a service desk’s request types', async () => {
    const { port } = await make()

    await expect(port.listRequestTypes('1')).resolves.toEqual([
      { id: '11', name: 'Get IT help', raisable: true },
      { id: '12', name: 'Offboard an employee', raisable: true },
      { id: '13', name: 'Offboarding triage (agents only)', raisable: false },
    ])
  })

  test('lists only the fields a request type requires', async () => {
    const { port } = await make()

    await expect(port.listRequiredFields('1', '11')).resolves.toEqual([
      'summary',
      'customfield_10050',
    ])
    await expect(port.listRequiredFields('1', '12')).resolves.toEqual(['summary'])
  })

  test('raises a request and answers its work item id and key', async () => {
    const { port } = await make()

    await expect(port.createRequest(newRequest)).resolves.toEqual({
      issueId: expect.any(String) as string,
      issueKey: expect.stringMatching(/^ITH-\d+$/) as string,
    })
  })

  test('reads a request by its key, answering its work item id and key', async () => {
    const { port } = await make()

    await expect(port.readRequest('ITH-5')).resolves.toEqual({
      issueId: '10500',
      issueKey: 'ITH-5',
    })
  })

  test('lists the bodies of a request’s internal comments', async () => {
    const { port } = await make()

    await expect(port.listInternalComments('ITH-5')).resolves.toEqual([
      'Laptop to be collected on the last day.',
    ])
  })

  test('adds an internal comment to a request', async () => {
    const { port } = await make()

    await expect(port.addInternalComment('ITH-5', pageNote)).resolves.toBeUndefined()
  })

  const cases = (Object.keys(call) as (keyof JsmPort)[]).flatMap((operation) =>
    portFailures.map((failure): [keyof JsmPort, HttpFailure] => [operation, failure]),
  )

  test.each(cases)('%s fails with %s like the product does', async (operation, failure) => {
    const { port, failNext } = await make()
    failNext(operation, failure)

    await expect(call[operation](port)).rejects.toMatchObject(expectedError(failure))
  })
})

describe('JSM fake keeps state', () => {
  test('an internal comment added to a request is listed with its others, a public one is not', async () => {
    const { jsm } = await fakeSite()
    jsm.state.comments['ITH-5']?.push({ body: 'Seen by the customer', public: true })

    await jsm.addInternalComment('ITH-5', pageNote)

    await expect(jsm.listInternalComments('ITH-5')).resolves.toEqual([
      'Laptop to be collected on the last day.',
      pageNote,
    ])
  })

  test('a work item outside every service project, or gone, is not a request', async () => {
    const { jira, jsm } = await fakeSite()
    const [softwareItem] = jira.state.workItems.filter(({ projectKey }) => projectKey !== 'ITH')

    await expect(jsm.readRequest(String(softwareItem?.key))).rejects.toMatchObject({
      code: 'NOT_VISIBLE',
    })
    await expect(jsm.listInternalComments('ITH-999')).rejects.toMatchObject({
      code: 'NOT_VISIBLE',
    })
    await expect(jsm.addInternalComment('ITH-999', pageNote)).rejects.toMatchObject({
      code: 'NOT_VISIBLE',
    })
  })

  test('a request with no comments lists none', async () => {
    const { jsm } = await fakeSite()

    await expect(jsm.listInternalComments('ITH-6')).resolves.toEqual([])
  })

  test('a raised request is a work item its reporter can find and delete in Jira', async () => {
    const { jira, jsm } = await fakeSite()

    const { issueId } = await jsm.createRequest(newRequest)

    expect(await jira.listWorkItemsReportedBy('ITH', jira.state.myself.accountId)).toContainEqual(
      expect.objectContaining({ id: issueId, summary: 'Offboarding: Ines Garcia' }),
    )
    await jira.deleteWorkItem(issueId)
    expect(
      (await jira.listWorkItemsReportedBy('ITH', jira.state.myself.accountId)).map(({ id }) => id),
    ).not.toContain(issueId)
  })

  test('an unknown service desk or request type is not visible', async () => {
    const { jsm } = await fakeSite()

    await expect(jsm.listRequestTypes('9')).resolves.toEqual([])
    await expect(jsm.listRequiredFields('1', '99')).rejects.toMatchObject({ code: 'NOT_VISIBLE' })
    jsm.state.requestTypes['9'] = [{ id: '12', name: 'Orphan', raisable: true, requiredFields: [] }]
    await expect(jsm.createRequest({ ...newRequest, serviceDeskId: '9' })).rejects.toMatchObject({
      code: 'NOT_VISIBLE',
    })
  })
})
