export type ServiceDesk = {
  id: string
  projectKey: string
  projectName: string
}

export type RequestType = { id: string; name: string; raisable: boolean }

export type NewRequest = {
  serviceDeskId: string
  requestTypeId: string
  summary: string
}

export type CreatedRequest = { issueId: string; issueKey: string }

export type ServiceRequest = { issueId: string; issueKey: string }

export type JsmPort = {
  listServiceDesks: (max: number) => Promise<ServiceDesk[]>
  listRequestTypes: (serviceDeskId: string) => Promise<RequestType[]>
  listRequiredFields: (serviceDeskId: string, requestTypeId: string) => Promise<string[]>
  createRequest: (request: NewRequest) => Promise<CreatedRequest>
  approversWaiting: (issueKey: string) => Promise<string[]>
  readRequest: (issueKey: string) => Promise<ServiceRequest>
  listInternalComments: (issueKey: string) => Promise<string[]>
  addInternalComment: (issueKey: string, body: string) => Promise<void>
}
