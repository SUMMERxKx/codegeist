import { graphAdapter } from '../../src/platform/atlassian/graph/graph-adapter'
import type { GraphPort } from '../../src/platform/atlassian/graph/graph-port'
import { failureQueue, type FailureQueue } from './failures'
import { recordedGraph } from './recorded-graph'
import type { Recording } from './recorded-http'

export type GraphState = { teamCountByAccount: Record<string, number> }

export type FakeGraph = GraphPort & FailureQueue<keyof GraphPort> & { state: GraphState }

export const fakeGraph = (initial: GraphState): FakeGraph => {
  const state = structuredClone(initial)
  const failures = failureQueue<keyof GraphPort>()
  return {
    failNext: failures.failNext,
    state,
    countTeamsOfUser: (accountId) =>
      failures.answer('countTeamsOfUser', () => state.teamCountByAccount[accountId] ?? 0),
  }
}

export const graphStateFrom = async (
  recording: Recording,
  accountId: string,
): Promise<GraphState> => ({
  teamCountByAccount: {
    [accountId]: await graphAdapter(recordedGraph(recording)).countTeamsOfUser(accountId),
  },
})
