import { describe, expect, test } from 'vitest'
import { jiraAdapter } from '../../../../src/platform/atlassian/jira/jira-adapter'
import type { JiraPort } from '../../../../src/platform/atlassian/jira/jira-port'
import { fakeJira, jiraStateFrom } from '../../../fakes/fake-jira'
import { expectedError, portFailures } from '../../../fakes/failures'
import { recordedHttp, type HttpFailure } from '../../../fakes/recorded-http'
import site from '../../../recordings/jira/site.json'

type Subject = {
  port: JiraPort
  failNext: (operation: keyof JiraPort, failure: HttpFailure) => void
}

const routes: Record<keyof JiraPort, string> = {
  hasGlobalPermission: 'GET /rest/api/3/mypermissions?permissions=ADMINISTER',
  listUsers: 'GET /rest/api/3/users/search?startAt=0&maxResults=100',
}

const subjects: [string, () => Promise<Subject>][] = [
  [
    'adapter over recorded answers',
    () => {
      const http = recordedHttp(site)
      return Promise.resolve({
        port: jiraAdapter(http),
        failNext: (operation, failure) => {
          http.failNext(routes[operation], failure)
        },
      })
    },
  ],
  [
    'stateful fake',
    async () => {
      const fake = fakeJira(await jiraStateFrom(site))
      return { port: fake, failNext: fake.failNext }
    },
  ],
]

const call: Record<keyof JiraPort, (port: JiraPort) => Promise<unknown>> = {
  hasGlobalPermission: (port) => port.hasGlobalPermission('ADMINISTER'),
  listUsers: (port) => port.listUsers(1000),
}

describe.each(subjects)('JiraPort contract, %s', (_, make) => {
  test('the recorded admin holds Administer Jira', async () => {
    const { port } = await make()

    await expect(port.hasGlobalPermission('ADMINISTER')).resolves.toBe(true)
  })

  test('lists every recorded user with their type and whether they are active', async () => {
    const { port } = await make()

    const users = await port.listUsers(1000)

    expect(users).toHaveLength(6)
    expect(users.filter((user) => user.active && user.accountType === 'atlassian')).toHaveLength(3)
    expect(users.map((user) => user.accountType)).toEqual(
      expect.arrayContaining(['atlassian', 'app', 'customer']),
    )
  })

  test('returns at most the users asked for', async () => {
    const { port } = await make()

    await expect(port.listUsers(2)).resolves.toHaveLength(2)
  })

  const cases = (Object.keys(call) as (keyof JiraPort)[]).flatMap((operation) =>
    portFailures.map((failure): [keyof JiraPort, HttpFailure] => [operation, failure]),
  )

  test.each(cases)('%s fails with %s like the product does', async (operation, failure) => {
    const { port, failNext } = await make()
    failNext(operation, failure)

    await expect(call[operation](port)).rejects.toMatchObject(expectedError(failure))
  })
})
