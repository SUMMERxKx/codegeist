import { AppError } from '../../../shared/errors'
import { readJson, type ProductAnswer } from '../product-http'
import type { GraphPort } from './graph-port'

export type GraphHttp = (
  query: string,
  variables: Record<string, unknown>,
  operationName: string,
) => Promise<ProductAnswer>

type TeamsAnswer = {
  data?: { atlassianUserInTeams?: { edges?: unknown[] } | null } | null
  errors?: { message?: string }[]
}

export const teamsOfUserOperation = 'handover_teamsOfUser'

export const teamsOfUserQuery = `
  query ${teamsOfUserOperation}($userId: ID!) {
    atlassianUserInTeams(userId: $userId, first: 25) {
      edges {
        __typename
      }
    }
  }
`

const userAri = (accountId: string) => `ari:cloud:identity::user/${accountId}`

export const graphAdapter = (http: GraphHttp): GraphPort => ({
  countTeamsOfUser: async (accountId: string) => {
    const answer = await http(
      teamsOfUserQuery,
      { userId: userAri(accountId) },
      teamsOfUserOperation,
    )
    const body = (await readJson(answer)) as TeamsAnswer
    if (body.errors?.length) {
      console.warn(
        'Teamwork Graph errors',
        body.errors.map((error) => error.message),
      )
      throw new AppError('PRODUCT_UNAVAILABLE')
    }
    return body.data?.atlassianUserInTeams?.edges?.length ?? 0
  },
})
