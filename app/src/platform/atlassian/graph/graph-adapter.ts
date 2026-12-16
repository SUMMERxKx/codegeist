import { AppError } from '../../../shared/errors'
import { readJson, type ProductAnswer } from '../product-http'
import type { GraphPort } from './graph-port'

export type GraphHttp = (
  query: string,
  variables: Record<string, unknown>,
  operationName: string,
) => Promise<ProductAnswer>

type Connection<Node> = { edges?: ({ node?: Node | null } | null)[] } | null

type GraphAnswer<Node> = {
  data?: Record<string, Connection<Node> | undefined> | null
  errors?: unknown[]
}

// The text of a GraphQL error can quote a person or a team, so only its kind is ever logged.
const logErrors = (operation: string, errors: number) => {
  console.warn(JSON.stringify({ productCall: 'failed', operation, kind: 'graphql_errors', errors }))
}

export const graphPageSize = 25

export const teamsOfUserOperation = 'handover_teamsOfUser'

export const teamsOfUserQuery = `
  query ${teamsOfUserOperation}($userId: ID!) {
    atlassianUserInTeams(userId: $userId, first: ${graphPageSize}) {
      edges {
        node {
          ... on AtlassianTeam {
            id
          }
        }
      }
    }
  }
`

export const teamMembersOperation = 'handover_teamMembers'

export const teamMembersQuery = `
  query ${teamMembersOperation}($teamAri: ID!) {
    atlassianTeamMembers(teamAri: $teamAri, first: ${graphPageSize}) {
      edges {
        node {
          ... on AtlassianUser {
            accountId
          }
        }
      }
    }
  }
`

const userAri = (accountId: string) => `ari:cloud:identity::user/${accountId}`

export const graphAdapter = (http: GraphHttp): GraphPort => {
  // Teamwork Graph answers 200 with an errors list for refusals and outages alike.
  const nodes = async <Node>(
    field: string,
    query: string,
    variables: Record<string, unknown>,
    operationName: string,
  ): Promise<Node[]> => {
    const body = (await readJson(await http(query, variables, operationName))) as GraphAnswer<Node>
    if (body.errors?.length) {
      logErrors(operationName, body.errors.length)
      throw new AppError('PRODUCT_UNAVAILABLE')
    }
    return (body.data?.[field]?.edges ?? []).flatMap((edge) => edge?.node ?? [])
  }

  return {
    listTeamsOf: async (accountId) =>
      (
        await nodes<{ id?: string }>(
          'atlassianUserInTeams',
          teamsOfUserQuery,
          { userId: userAri(accountId) },
          teamsOfUserOperation,
        )
      ).flatMap(({ id }) => id ?? []),
    listTeamMembers: async (teamId) =>
      (
        await nodes<{ accountId?: string }>(
          'atlassianTeamMembers',
          teamMembersQuery,
          { teamAri: teamId },
          teamMembersOperation,
        )
      ).flatMap(({ accountId }) => accountId ?? []),
  }
}
