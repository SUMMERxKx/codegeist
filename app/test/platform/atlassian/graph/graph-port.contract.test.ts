import { describe, expect, test } from 'vitest'
import { graphAdapter } from '../../../../src/platform/atlassian/graph/graph-adapter'
import type { GraphPort } from '../../../../src/platform/atlassian/graph/graph-port'
import { graphSite } from '../../../fakes/dev-site'
import { expectedError, portFailures } from '../../../fakes/failures'
import { fakeGraph, graphStateFrom } from '../../../fakes/fake-graph'
import { recordedGraph, type GraphOperation } from '../../../fakes/recorded-graph'
import type { HttpFailure } from '../../../fakes/recorded-http'

type Subject = {
  port: GraphPort
  failNext: (operation: keyof GraphPort, failure: HttpFailure) => void
}

const member = '712020:aaaaaaaa-0000-4000-8000-000000000001'
const teammate = '712020:aaaaaaaa-0000-4000-8000-000000000003'
const firstTeam = 'ari:cloud:identity::team/aaaaaaaa-0000-4000-8000-00000000a001'
const secondTeam = 'ari:cloud:identity::team/aaaaaaaa-0000-4000-8000-00000000a002'

const operationOf: Record<keyof GraphPort, GraphOperation> = {
  listTeamsOf: 'handover_teamsOfUser',
  listTeamMembers: 'handover_teamMembers',
}

const call: Record<keyof GraphPort, (port: GraphPort) => Promise<unknown>> = {
  listTeamsOf: (port) => port.listTeamsOf(member),
  listTeamMembers: (port) => port.listTeamMembers(firstTeam),
}

const subjects: [string, () => Promise<Subject>][] = [
  [
    'adapter over recorded answers',
    () => {
      const graph = recordedGraph(graphSite)
      return Promise.resolve({
        port: graphAdapter(graph),
        failNext: (operation, failure) => {
          graph.failNext(operationOf[operation], failure)
        },
      })
    },
  ],
  [
    'stateful fake',
    async () => {
      const fake = fakeGraph(await graphStateFrom(graphSite, member))
      return { port: fake, failNext: fake.failNext }
    },
  ],
]

describe.each(subjects)('GraphPort contract, %s', (_, make) => {
  test('lists the recorded teams of a user by their ids', async () => {
    const { port } = await make()

    await expect(port.listTeamsOf(member)).resolves.toEqual([firstTeam, secondTeam])
  })

  test('lists a team’s members by account id', async () => {
    const { port } = await make()

    await expect(port.listTeamMembers(firstTeam)).resolves.toEqual([member, teammate])
  })

  const cases = (Object.keys(call) as (keyof GraphPort)[]).flatMap((operation) =>
    portFailures.map((failure): [keyof GraphPort, HttpFailure] => [operation, failure]),
  )

  test.each(cases)('%s fails with %s like the product does', async (operation, failure) => {
    const { port, failNext } = await make()
    failNext(operation, failure)

    await expect(call[operation](port)).rejects.toMatchObject(expectedError(failure))
  })
})

describe('graph adapter', () => {
  test('asks for the user by their identity ARI, and for a team by its id', async () => {
    const graph = recordedGraph(graphSite)

    await graphAdapter(graph).listTeamsOf('712020:abc')
    await graphAdapter(graph).listTeamMembers(firstTeam)

    expect(graph.variables).toEqual([
      { userId: 'ari:cloud:identity::user/712020:abc' },
      { teamAri: firstTeam },
    ])
  })

  test('an answer without the field, or with empty edges, lists nothing', async () => {
    const graph = recordedGraph({
      handover_teamsOfUser: { status: 200, body: { data: { atlassianUserInTeams: null } } },
      handover_teamMembers: {
        status: 200,
        body: { data: { atlassianTeamMembers: { edges: [null, { node: null }, { node: {} }] } } },
      },
    })

    await expect(graphAdapter(graph).listTeamsOf('712020:abc')).resolves.toEqual([])
    await expect(graphAdapter(graph).listTeamMembers(firstTeam)).resolves.toEqual([])
  })

  test('a 200 that lists GraphQL errors is a failure, never an empty answer', async () => {
    const refused = {
      status: 200,
      body: { errors: [{ message: 'Permission checks are temporarily unavailable' }] },
    }
    const graph = recordedGraph({ handover_teamsOfUser: refused, handover_teamMembers: refused })

    await expect(graphAdapter(graph).listTeamsOf('712020:abc')).rejects.toMatchObject({
      code: 'PRODUCT_UNAVAILABLE',
    })
    await expect(graphAdapter(graph).listTeamMembers(firstTeam)).rejects.toMatchObject({
      code: 'PRODUCT_UNAVAILABLE',
    })
  })
})
