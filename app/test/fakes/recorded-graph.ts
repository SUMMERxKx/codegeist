import {
  teamMembersOperation,
  teamsOfUserOperation,
  type GraphHttp,
} from '../../src/platform/atlassian/graph/graph-adapter'
import { recordedHttp, type HttpFailure, type Recording } from './recorded-http'

export type GraphOperation = typeof teamsOfUserOperation | typeof teamMembersOperation

export type GraphRecordings = Record<GraphOperation, Recording>

export type RecordedGraph = GraphHttp & {
  answerNext: (operation: GraphOperation, recording: Recording) => void
  failNext: (operation: GraphOperation, failure: HttpFailure) => void
  variables: Record<string, unknown>[]
}

const routeOf = (operation: string) => `POST /gateway/api/graphql/twg ${operation}`

export const recordedGraph = (recordings: GraphRecordings): RecordedGraph => {
  const http = recordedHttp(
    Object.fromEntries(
      Object.entries(recordings).map(([operation, recording]) => [routeOf(operation), recording]),
    ),
  )
  const variables: Record<string, unknown>[] = []
  const graph: GraphHttp = (_query, sent, operationName) => {
    variables.push(sent)
    return http({ method: 'POST', path: `/gateway/api/graphql/twg ${operationName}` })
  }
  return Object.assign(graph, {
    answerNext: (operation: GraphOperation, next: Recording) => {
      http.answerNext(routeOf(operation), next)
    },
    failNext: (operation: GraphOperation, failure: HttpFailure) => {
      http.failNext(routeOf(operation), failure)
    },
    variables,
  })
}
