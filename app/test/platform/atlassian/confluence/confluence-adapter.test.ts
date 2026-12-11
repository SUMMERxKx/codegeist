import { describe, expect, test } from 'vitest'
import { fakeConfluence } from '../../../fakes/fake-confluence'
import site from '../../../recordings/confluence/site.json'

describe('confluence adapter', () => {
  test('lists spaces with id, key and name only', async () => {
    await expect(fakeConfluence(site).listSpaces(1)).resolves.toEqual([
      { id: '98305', key: 'IT', name: 'IT Operations' },
    ])
  })

  test('a 503 is a product outage with the wait Confluence asked for', async () => {
    const confluence = fakeConfluence(site)
    confluence.http.failNext('GET /wiki/api/v2/spaces?limit=1', {
      status: 503,
      headers: { 'retry-after': '5' },
    })

    await expect(confluence.listSpaces(1)).rejects.toMatchObject({
      code: 'PRODUCT_UNAVAILABLE',
      retryAfterSeconds: 5,
    })
  })
})
