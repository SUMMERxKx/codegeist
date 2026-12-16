import { describe, expect, test, vi } from 'vitest'
import { recordedGraph } from '../../../fakes/recorded-graph'
import {
  graphAdapter,
  graphPageSize,
  teamMembersOperation,
  teamMembersQuery,
  teamsOfUserOperation,
  teamsOfUserQuery,
} from '../../../../src/platform/atlassian/graph/graph-adapter'

const gatewayOperationName = /^[A-Za-z0-9]{3,}_[A-Za-z0-9]{4,}$/

const queries = [
  [teamsOfUserOperation, teamsOfUserQuery],
  [teamMembersOperation, teamMembersQuery],
] as const

describe('graph adapter', () => {
  test.each(queries)(
    '%s is named the way the Teamwork Graph gateway requires: company_operation',
    (operation) => {
      expect(operation).toMatch(gatewayOperationName)
      expect(operation.length).toBeLessThanOrEqual(100)
    },
  )

  test.each(queries)('%s declares the operation name it is sent with', (operation, query) => {
    expect(query).toContain(`query ${operation}(`)
  })

  test.each(queries)('%s asks for no more than a curated query allows', (_, query) => {
    expect(graphPageSize).toBeLessThanOrEqual(25)
    expect(query).toContain(`first: ${graphPageSize}`)
  })

  test('teams and people the graph answers without an id are left out', async () => {
    const graph = graphAdapter(
      recordedGraph({
        [teamsOfUserOperation]: {
          status: 200,
          body: {
            data: { atlassianUserInTeams: { edges: [{ node: { id: 't' } }, { node: {} }, null] } },
          },
        },
        [teamMembersOperation]: {
          status: 200,
          body: { data: { atlassianTeamMembers: { edges: [{ node: { accountId: 'a' } }, {}] } } },
        },
      }),
    )

    await expect(graph.listTeamsOf('a')).resolves.toEqual(['t'])
    await expect(graph.listTeamMembers('t')).resolves.toEqual(['a'])
  })

  test('errors are logged as a fixed kind, the operation and how many, never their text', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const graph = graphAdapter(
      recordedGraph({
        [teamsOfUserOperation]: {
          status: 200,
          body: {
            errors: [
              { message: 'Cannot resolve team Project Falcon for Priya Shah' },
              { message: 'Project Falcon is restricted', extensions: { team: 'Project Falcon' } },
            ],
          },
        },
        [teamMembersOperation]: { status: 200, body: {} },
      }),
    )

    await expect(graph.listTeamsOf('a')).rejects.toMatchObject({ code: 'PRODUCT_UNAVAILABLE' })

    expect(warn.mock.calls).toEqual([
      [
        JSON.stringify({
          productCall: 'failed',
          operation: teamsOfUserOperation,
          kind: 'graphql_errors',
          errors: 2,
        }),
      ],
    ])
    warn.mockRestore()
  })

  test('an answer with no data lists nothing', async () => {
    const graph = graphAdapter(
      recordedGraph({
        [teamsOfUserOperation]: { status: 200, body: { data: null } },
        [teamMembersOperation]: { status: 200, body: {} },
      }),
    )

    await expect(graph.listTeamsOf('a')).resolves.toEqual([])
    await expect(graph.listTeamMembers('t')).resolves.toEqual([])
  })
})
