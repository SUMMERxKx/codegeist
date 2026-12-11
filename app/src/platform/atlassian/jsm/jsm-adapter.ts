import { productPath, readJson, type ProductHttp } from '../product-http'
import type { CreatedRequest, JsmPort, RequestType, ServiceDesk } from './jsm-port'

type Paged<Value> = {
  values?: Value[]
  isLastPage?: boolean
}

type ApprovalAnswer = {
  finalDecision?: string
  approvers?: { approver?: { accountId?: string }; approverDecision?: string }[]
}

type FieldsAnswer = { requestTypeFields?: { fieldId: string; required?: boolean }[] }

const serviceDesksPerPage = 50
const requestTypeLimit = 50
const approvalLimit = 50

const waitingOn = ({ finalDecision, approvers }: ApprovalAnswer): string[] =>
  finalDecision === 'pending'
    ? (approvers ?? []).flatMap(({ approver, approverDecision }) =>
        approverDecision === 'pending' && approver?.accountId ? [approver.accountId] : [],
      )
    : []

export const jsmAdapter = (http: ProductHttp): JsmPort => {
  const get = async (path: string) => readJson(await http({ method: 'GET', path }))

  return {
    listServiceDesks: async (max: number) => {
      const desks: ServiceDesk[] = []
      for (let start = 0; start < max; start += serviceDesksPerPage) {
        const page = (await get(
          productPath`/rest/servicedeskapi/servicedesk?start=${start}&limit=${serviceDesksPerPage}`,
        )) as Paged<ServiceDesk>
        const values = page.values ?? []
        desks.push(
          ...values.map(({ id, projectKey, projectName }) => ({ id, projectKey, projectName })),
        )
        if (page.isLastPage !== false || values.length === 0) break
      }
      return desks.slice(0, max)
    },

    listRequestTypes: async (serviceDeskId) => {
      const page = (await get(
        productPath`/rest/servicedeskapi/servicedesk/${serviceDeskId}/requesttype?limit=${requestTypeLimit}`,
      )) as Paged<RequestType>
      return (page.values ?? []).map(({ id, name }) => ({ id, name }))
    },

    listRequiredFields: async (serviceDeskId, requestTypeId) => {
      const body = (await get(
        productPath`/rest/servicedeskapi/servicedesk/${serviceDeskId}/requesttype/${requestTypeId}/field`,
      )) as FieldsAnswer
      return (body.requestTypeFields ?? [])
        .filter((field) => field.required === true)
        .map((field) => field.fieldId)
    },

    createRequest: async (request) => {
      const answer = await http({
        method: 'POST',
        path: '/rest/servicedeskapi/request',
        body: {
          serviceDeskId: request.serviceDeskId,
          requestTypeId: request.requestTypeId,
          requestFieldValues: { summary: request.summary },
        },
      })
      const { issueId, issueKey } = (await readJson(answer)) as CreatedRequest
      return { issueId, issueKey }
    },

    approversWaiting: async (issueKey) => {
      const page = (await get(
        productPath`/rest/servicedeskapi/request/${issueKey}/approval?limit=${approvalLimit}`,
      )) as Paged<ApprovalAnswer>
      return [...new Set((page.values ?? []).flatMap(waitingOn))]
    },
  }
}
