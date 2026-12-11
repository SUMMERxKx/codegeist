import type { GraphHttp } from '../../src/platform/atlassian/graph/graph-adapter'
import { recordedHttp, type HttpFailure, type Recording } from './recorded-http'

export type RecordedGraph = GraphHttp & {
  answerNext: (recording: Recording) => void
  failNext: (failure: HttpFailure) => void
  variables: Record<string, unknown>[]
}

const route = 'GET /gateway/api/graphql/twg'

export const recordedGraph = (recording: Recording): RecordedGraph => {
  const http = recordedHttp({ [route]: recording })
  const variables: Record<string, unknown>[] = []
  const graph: GraphHttp = (_query, sent) => {
    variables.push(sent)
    return http({ method: 'GET', path: '/gateway/api/graphql/twg' })
  }
  return Object.assign(graph, {
    answerNext: (next: Recording) => {
      http.answerNext(route, next)
    },
    failNext: (failure: HttpFailure) => {
      http.failNext(route, failure)
    },
    variables,
  })
}
