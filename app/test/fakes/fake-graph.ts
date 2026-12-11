import { graphAdapter } from '../../src/platform/atlassian/graph/graph-adapter'
import type { GraphPort } from '../../src/platform/atlassian/graph/graph-port'
import { failureQueue, type FailureQueue } from './failures'
import { recordedGraph, type GraphRecordings } from './recorded-graph'

export type GraphState = { teams: Record<string, string[]> }

export type FakeGraph = GraphPort & FailureQueue<keyof GraphPort> & { state: GraphState }

export const fakeGraph = (initial: GraphState): FakeGraph => {
  const state = structuredClone(initial)
  const failures = failureQueue<keyof GraphPort>()
  return {
    failNext: failures.failNext,
    state,
    listTeamsOf: (accountId) =>
      failures.answer('listTeamsOf', () =>
        Object.keys(state.teams).filter((team) => state.teams[team]?.includes(accountId)),
      ),
    listTeamMembers: (teamId) =>
      failures.answer('listTeamMembers', () => [...(state.teams[teamId] ?? [])]),
  }
}

export const graphStateFrom = async (
  recordings: GraphRecordings,
  accountId: string,
): Promise<GraphState> => {
  const graph = graphAdapter(recordedGraph(recordings))
  const teams = await graph.listTeamsOf(accountId)
  return {
    teams: Object.fromEntries(
      await Promise.all(teams.map(async (team) => [team, await graph.listTeamMembers(team)])),
    ) as Record<string, string[]>,
  }
}
