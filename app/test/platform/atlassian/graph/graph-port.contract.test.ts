import { describe, expect, test } from 'vitest'
import { graphAdapter } from '../../../../src/platform/atlassian/graph/graph-adapter'
import type { GraphPort } from '../../../../src/platform/atlassian/graph/graph-port'
import { expectedError, portFailures } from '../../../fakes/failures'
import { fakeGraph, graphStateFrom } from '../../../fakes/fake-graph'
import { recordedGraph } from '../../../fakes/recorded-graph'
import type { HttpFailure } from '../../../fakes/recorded-http'
import teamsOfUser from '../../../recordings/graph/teams-of-user.json'

type Subject = { port: GraphPort; failNext: (failure: HttpFailure) => void }

const member = '712020:member'

const subjects: [string, () => Promise<Subject>][] = [
  [
    'adapter over recorded answers',
    () => {
      const graph = recordedGraph(teamsOfUser)
      return Promise.resolve({ port: graphAdapter(graph), failNext: graph.failNext })
    },
  ],
  [
    'stateful fake',
    async () => {
      const fake = fakeGraph(await graphStateFrom(teamsOfUser, member))
      return {
        port: fake,
        failNext: (failure) => {
          fake.failNext('countTeamsOfUser', failure)
        },
      }
    },
  ],
]

describe.each(subjects)('GraphPort contract, %s', (_, make) => {
  test('counts the recorded teams of a user', async () => {
    const { port } = await make()

    await expect(port.countTeamsOfUser(member)).resolves.toBe(2)
  })

  test.each(portFailures)(
    'countTeamsOfUser fails with %s like the product does',
    async (failure) => {
      const { port, failNext } = await make()
      failNext(failure)

      await expect(port.countTeamsOfUser(member)).rejects.toMatchObject(expectedError(failure))
    },
  )
})

describe('graph adapter', () => {
  test('asks for the user by their identity ARI', async () => {
    const graph = recordedGraph(teamsOfUser)

    await graphAdapter(graph).countTeamsOfUser('712020:abc')

    expect(graph.variables).toEqual([{ userId: 'ari:cloud:identity::user/712020:abc' }])
  })

  test('an answer without the field counts no teams', async () => {
    const graph = recordedGraph({ status: 200, body: { data: { atlassianUserInTeams: null } } })

    await expect(graphAdapter(graph).countTeamsOfUser('712020:abc')).resolves.toBe(0)
  })

  test('a 200 that lists GraphQL errors is a failure, never an empty answer', async () => {
    const graph = recordedGraph({
      status: 200,
      body: { errors: [{ message: 'Field is not defined' }] },
    })

    await expect(graphAdapter(graph).countTeamsOfUser('712020:abc')).rejects.toMatchObject({
      code: 'PRODUCT_UNAVAILABLE',
    })
  })
})
