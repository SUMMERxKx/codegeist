import api, { assumeTrustedRoute, type APIResponse, type RequestInit } from '@forge/api'
import { confluenceAdapter } from './confluence/confluence-adapter'
import { graphAdapter } from './graph/graph-adapter'
import { jiraAdapter } from './jira/jira-adapter'
import { jsmAdapter } from './jsm/jsm-adapter'
import type { ProductAnswer, ProductHttp, ProductRequest } from './product-http'
import type { ProductPorts } from './product-ports'

const toAnswer = (response: APIResponse): ProductAnswer => ({
  status: response.status,
  header: (name) => response.headers.get(name),
  json: () => response.json() as Promise<unknown>,
})

const toInit = ({ method }: ProductRequest): RequestInit => ({
  method,
  headers: { Accept: 'application/json' },
})

export const productPortsAsUser = (): ProductPorts => {
  const user = api.asUser()
  const jiraHttp: ProductHttp = async (request) =>
    toAnswer(await user.requestJira(assumeTrustedRoute(request.path), toInit(request)))
  const confluenceHttp: ProductHttp = async (request) =>
    toAnswer(await user.requestConfluence(assumeTrustedRoute(request.path), toInit(request)))

  return {
    jira: jiraAdapter(jiraHttp),
    jsm: jsmAdapter(jiraHttp),
    confluence: confluenceAdapter(confluenceHttp),
    graph: graphAdapter(async (query, variables) =>
      toAnswer(await user.requestTeamworkGraph(query, variables)),
    ),
  }
}
