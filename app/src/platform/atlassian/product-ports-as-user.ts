import api, { assumeTrustedRoute, type APIResponse, type RequestInit } from '@forge/api'
import { confluenceAdapter } from './confluence/confluence-adapter'
import { logFailures, type FailureLine } from './failure-log'
import { graphAdapter } from './graph/graph-adapter'
import { jiraAdapter } from './jira/jira-adapter'
import { jsmAdapter } from './jsm/jsm-adapter'
import type { ProductAnswer, ProductRequest } from './product-http'
import type { ProductPorts } from './product-ports'

const toAnswer = (response: APIResponse): ProductAnswer => ({
  status: response.status,
  header: (name) => response.headers.get(name),
  json: () => response.json() as Promise<unknown>,
})

const toInit = ({ method, body }: ProductRequest): RequestInit =>
  body === undefined
    ? { method, headers: { Accept: 'application/json' } }
    : {
        method,
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }

const warn = (line: FailureLine): void => {
  console.warn(JSON.stringify(line))
}

export const productPortsAsUser = (): ProductPorts => {
  const user = api.asUser()
  const jiraHttp = logFailures(
    async (request) =>
      toAnswer(await user.requestJira(assumeTrustedRoute(request.path), toInit(request))),
    warn,
  )
  const confluenceHttp = logFailures(
    async (request) =>
      toAnswer(await user.requestConfluence(assumeTrustedRoute(request.path), toInit(request))),
    warn,
  )

  return {
    jira: jiraAdapter(jiraHttp),
    jsm: jsmAdapter(jiraHttp),
    confluence: confluenceAdapter(confluenceHttp),
    graph: graphAdapter(async (query, variables, operationName) =>
      toAnswer(await user.requestTeamworkGraph(query, variables, operationName)),
    ),
  }
}
