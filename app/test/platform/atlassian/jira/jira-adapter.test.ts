import { describe, expect, test } from 'vitest'
import { jiraAdapter } from '../../../../src/platform/atlassian/jira/jira-adapter'
import { recordedHttp } from '../../../fakes/recorded-http'

const usersPage = (startAt: number) =>
  `GET /rest/api/3/users/search?startAt=${startAt}&maxResults=100`

const users = (from: number, size: number) =>
  Array.from({ length: size }, (_, index) => ({
    accountId: `712020:user-${from + index}`,
    accountType: 'atlassian',
    active: true,
  }))

describe('jira adapter', () => {
  test('pages through users until a short page', async () => {
    const http = recordedHttp({
      [usersPage(0)]: { status: 200, body: users(0, 100) },
      [usersPage(100)]: { status: 200, body: users(100, 7) },
    })

    await expect(jiraAdapter(http).listUsers(1000)).resolves.toHaveLength(107)
    expect(http.calls).toEqual([usersPage(0), usersPage(100)])
  })

  test('stops asking once it has the most users wanted', async () => {
    const http = recordedHttp({ [usersPage(0)]: { status: 200, body: users(0, 100) } })

    await expect(jiraAdapter(http).listUsers(100)).resolves.toHaveLength(100)
    expect(http.calls).toEqual([usersPage(0)])
  })

  test('an account type Jira adds later reads as unknown', async () => {
    const http = recordedHttp({
      [usersPage(0)]: { status: 200, body: [{ accountId: '1', accountType: 'robot' }] },
    })

    await expect(jiraAdapter(http).listUsers(10)).resolves.toEqual([
      { accountId: '1', accountType: 'unknown', active: false },
    ])
  })

  test('a permission missing from the answer is not held', async () => {
    const http = recordedHttp({
      'GET /rest/api/3/mypermissions?permissions=ADMINISTER': { status: 200, body: {} },
    })

    await expect(jiraAdapter(http).hasGlobalPermission('ADMINISTER')).resolves.toBe(false)
  })
})
