import { describe, expect, test } from 'vitest'
import { fakeJira } from '../../../fakes/fake-jira'
import admin from '../../../recordings/jira/admin.json'

const myPermissions = 'GET /rest/api/3/mypermissions?permissions=ADMINISTER'

describe('jira adapter', () => {
  test('reads Administer Jira from the recorded permissions answer', async () => {
    const jira = fakeJira(admin)

    await expect(jira.hasGlobalPermission('ADMINISTER')).resolves.toBe(true)
  })

  test('a 429 becomes RATE_LIMITED with the seconds Jira asked for', async () => {
    const jira = fakeJira(admin)
    jira.http.failNext(myPermissions, { status: 429, headers: { 'Retry-After': '30' } })

    await expect(jira.hasGlobalPermission('ADMINISTER')).rejects.toMatchObject({
      code: 'RATE_LIMITED',
      retryAfterSeconds: 30,
    })
  })

  test('a 404 means not visible to the caller, never gone', async () => {
    const jira = fakeJira(admin)
    jira.http.failNext(myPermissions, { status: 404 })

    await expect(jira.hasGlobalPermission('ADMINISTER')).rejects.toMatchObject({
      code: 'NOT_VISIBLE',
    })
  })
})
