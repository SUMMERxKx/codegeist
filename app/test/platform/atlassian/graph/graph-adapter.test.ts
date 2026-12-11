import { describe, expect, test } from 'vitest'
import { fakeGraph } from '../../../fakes/fake-graph'
import teamsOfUser from '../../../recordings/graph/teams-of-user.json'

describe('graph adapter', () => {
  test('counts the teams of a user, asked by their identity ARI', async () => {
    const graph = fakeGraph(teamsOfUser)

    await expect(graph.countTeamsOfUser('712020:abc')).resolves.toBe(2)
    expect(graph.variables).toEqual([{ userId: 'ari:cloud:identity::user/712020:abc' }])
  })

  test('an answer without teams counts none', async () => {
    const graph = fakeGraph({ status: 200, body: { data: { atlassianUserInTeams: null } } })

    await expect(graph.countTeamsOfUser('712020:abc')).resolves.toBe(0)
  })

  test('a 200 that lists GraphQL errors is a failure, not an empty answer', async () => {
    const graph = fakeGraph(teamsOfUser)
    graph.failNext({ status: 200, body: { errors: [{ message: 'Field is not defined' }] } })

    await expect(graph.countTeamsOfUser('712020:abc')).rejects.toMatchObject({
      code: 'PRODUCT_UNAVAILABLE',
    })
  })
})
