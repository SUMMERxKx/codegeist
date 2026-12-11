import { graphAdapter } from '../../src/platform/atlassian/graph/graph-adapter'
import type { GraphPort } from '../../src/platform/atlassian/graph/graph-port'
import { recordedHttp, type Recording } from './recorded-http'

export type FakeGraph = GraphPort & {
  failNext: (recording: Recording) => void
  variables: Record<string, unknown>[]
}

const graphRoute = 'POST /graphql/twg'

export const fakeGraph = (recording: Recording): FakeGraph => {
  const http = recordedHttp({ [graphRoute]: recording })
  const variables: Record<string, unknown>[] = []
  const port = graphAdapter((_query, sent) => {
    variables.push(sent)
    return http({ method: 'POST', path: '/graphql/twg' })
  })
  return {
    ...port,
    failNext: (failure) => {
      http.failNext(graphRoute, failure)
    },
    variables,
  }
}
