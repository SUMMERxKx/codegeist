import { describe, expect, test } from 'vitest'
import { fakeJira } from '../../../fakes/fake-jira'
import site from '../../../recordings/jira/site.json'

const myPermissions = 'GET /rest/api/3/mypermissions?permissions=ADMINISTER'
const firstUsersPage = 'GET /rest/api/3/users/search?startAt=0&maxResults=100'

const userPage = (from: number, size: number) =>
  Array.from({ length: size }, (_, index) => ({
    accountId: `712020:user-${from + index}`,
    accountType: 'atlassian',
    active: true,
  }))

describe('jira adapter', () => {
  test('reads Administer Jira from the recorded permissions answer', async () => {
    const jira = fakeJira(site)

    await expect(jira.hasGlobalPermission('ADMINISTER')).resolves.toBe(true)
  })

  test('a 429 becomes RATE_LIMITED with the seconds Jira asked for', async () => {
    const jira = fakeJira(site)
    jira.http.failNext(myPermissions, { status: 429, headers: { 'Retry-After': '30' } })

    await expect(jira.hasGlobalPermission('ADMINISTER')).rejects.toMatchObject({
      code: 'RATE_LIMITED',
      retryAfterSeconds: 30,
    })
  })

  test('a 404 means not visible to the caller, never gone', async () => {
    const jira = fakeJira(site)
    jira.http.failNext(myPermissions, { status: 404 })

    await expect(jira.hasGlobalPermission('ADMINISTER')).rejects.toMatchObject({
      code: 'NOT_VISIBLE',
    })
  })

  test('lists users with their type and whether they are active', async () => {
    const users = await fakeJira(site).listUsers(1000)

    expect(users).toHaveLength(6)
    expect(users[3]).toEqual({
      accountId: '712020:aaaaaaaa-0000-4000-8000-000000000004',
      accountType: 'atlassian',
      active: false,
    })
    expect(users.map((user) => user.accountType)).toContain('app')
  })

  test('pages through users until a short page', async () => {
    const jira = fakeJira({
      [firstUsersPage]: { status: 200, body: userPage(0, 100) },
      'GET /rest/api/3/users/search?startAt=100&maxResults=100': {
        status: 200,
        body: userPage(100, 7),
      },
    })

    await expect(jira.listUsers(1000)).resolves.toHaveLength(107)
    expect(jira.http.calls).toHaveLength(2)
  })

  test('stops at the most users asked for', async () => {
    const jira = fakeJira({ [firstUsersPage]: { status: 200, body: userPage(0, 100) } })

    await expect(jira.listUsers(100)).resolves.toHaveLength(100)
    expect(jira.http.calls).toEqual([firstUsersPage])
  })
})
