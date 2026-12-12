import { jsmAdapter } from '../../src/platform/atlassian/jsm/jsm-adapter'
import type { JsmPort, RequestType, ServiceDesk } from '../../src/platform/atlassian/jsm/jsm-port'
import { AppError } from '../../src/shared/errors'
import { recordedRequestKey, type FakeJira } from './fake-jira'
import { failureQueue, type FailureQueue } from './failures'
import { recordedHttp, type Recordings } from './recorded-http'

export type FakeRequestType = RequestType & { requiredFields: string[] }

export type FakeComment = { body: string; public: boolean }

export type JsmState = {
  serviceDesks: ServiceDesk[]
  requestTypes: Record<string, FakeRequestType[]>
  waitingApprovers: Record<string, string[]>
  comments: Record<string, FakeComment[]>
}

export const recordedApprovalRequests = ['ITH-6', 'ITH-7']

export type FakeJsm = JsmPort & FailureQueue<keyof JsmPort> & { state: JsmState }

export const fakeJsm = (
  initial: JsmState,
  jira: Pick<FakeJira, 'addRequest' | 'state'>,
): FakeJsm => {
  const state = structuredClone(initial)
  const failures = failureQueue<keyof JsmPort>()
  const desk = (id: string) => {
    const found = state.serviceDesks.find((serviceDesk) => serviceDesk.id === id)
    if (!found) throw new AppError('NOT_VISIBLE')
    return found
  }
  const requestType = (deskId: string, typeId: string) => {
    const found = (state.requestTypes[deskId] ?? []).find(({ id }) => id === typeId)
    if (!found) throw new AppError('NOT_VISIBLE')
    return found
  }
  const request = (issueKey: string) => {
    const deskProjects = state.serviceDesks.map(({ projectKey }) => projectKey)
    const found = jira.state.workItems.find(
      ({ key, projectKey }) => key === issueKey && deskProjects.includes(projectKey),
    )
    if (!found) throw new AppError('NOT_VISIBLE')
    return found
  }
  return {
    failNext: failures.failNext,
    state,
    listServiceDesks: (max) =>
      failures.answer('listServiceDesks', () =>
        state.serviceDesks.slice(0, max).map((serviceDesk) => ({ ...serviceDesk })),
      ),
    listRequestTypes: (deskId) =>
      failures.answer('listRequestTypes', () =>
        (state.requestTypes[deskId] ?? []).map(({ id, name, raisable }) => ({
          id,
          name,
          raisable,
        })),
      ),
    listRequiredFields: (deskId, typeId) =>
      failures.answer('listRequiredFields', () => [...requestType(deskId, typeId).requiredFields]),
    createRequest: (request) =>
      failures.answer('createRequest', () => {
        requestType(request.serviceDeskId, request.requestTypeId)
        const { id, key } = jira.addRequest(desk(request.serviceDeskId).projectKey, request.summary)
        return { issueId: id, issueKey: key }
      }),
    approversWaiting: (issueKey) =>
      failures.answer('approversWaiting', () => {
        const waiting = state.waitingApprovers[issueKey]
        if (!waiting) throw new AppError('NOT_VISIBLE')
        return [...waiting]
      }),
    readRequest: (issueKey) =>
      failures.answer('readRequest', () => {
        const { id, key } = request(issueKey)
        return { issueId: id, issueKey: key }
      }),
    listInternalComments: (issueKey) =>
      failures.answer('listInternalComments', () => {
        request(issueKey)
        return (state.comments[issueKey] ?? []).flatMap((comment) =>
          comment.public ? [] : [comment.body],
        )
      }),
    addInternalComment: (issueKey, body) =>
      failures.answer('addInternalComment', () => {
        request(issueKey)
        state.comments[issueKey] = [...(state.comments[issueKey] ?? []), { body, public: false }]
      }),
  }
}

export const jsmStateFrom = async (recordings: Recordings): Promise<JsmState> => {
  const jsm = jsmAdapter(recordedHttp(recordings))
  const serviceDesks = await jsm.listServiceDesks(100)
  const requestTypes = await Promise.all(
    serviceDesks.map(async ({ id }) => {
      const types = await jsm.listRequestTypes(id)
      const withFields = await Promise.all(
        types.map(async (type) => ({
          ...type,
          requiredFields: await jsm.listRequiredFields(id, type.id),
        })),
      )
      return [id, withFields] as const
    }),
  )
  const waitingApprovers = await Promise.all(
    recordedApprovalRequests.map(async (key) => [key, await jsm.approversWaiting(key)] as const),
  )
  const internal = await jsm.listInternalComments(recordedRequestKey)
  return {
    serviceDesks,
    requestTypes: Object.fromEntries(requestTypes),
    waitingApprovers: Object.fromEntries(waitingApprovers),
    comments: { [recordedRequestKey]: internal.map((body) => ({ body, public: false })) },
  }
}
