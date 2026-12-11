import { describe, expect, test } from 'vitest'
import { fakeJsm } from '../../../fakes/fake-jsm'
import site from '../../../recordings/jsm/site.json'

describe('jsm adapter', () => {
  test('lists service desks with their project', async () => {
    await expect(fakeJsm(site).listServiceDesks(100)).resolves.toEqual([
      { id: '1', projectKey: 'ITH', projectName: 'IT Help' },
    ])
  })

  test('a site without Jira Service Management answers not visible', async () => {
    const jsm = fakeJsm(site)
    jsm.http.failNext('GET /rest/servicedeskapi/servicedesk?start=0&limit=50', { status: 404 })

    await expect(jsm.listServiceDesks(100)).rejects.toMatchObject({ code: 'NOT_VISIBLE' })
  })
})
