import { describe, expect, test } from 'vitest'
import { confluenceAdapter } from '../../../../src/platform/atlassian/confluence/confluence-adapter'
import { recordedHttp } from '../../../fakes/recorded-http'

describe('confluence adapter', () => {
  test('an answer without results lists no spaces', async () => {
    const http = recordedHttp({ 'GET /wiki/api/v2/spaces?limit=1': { status: 200, body: {} } })

    await expect(confluenceAdapter(http).listSpaces(1)).resolves.toEqual([])
  })
})

describe('confluence adapter, pages', () => {
  test('a page is created current, in its space, from storage format', async () => {
    const http = recordedHttp({
      'POST /wiki/api/v2/pages': { status: 200, body: { id: '5', title: 't' } },
    })

    await confluenceAdapter(http).createPage({
      spaceId: '98305',
      title: 't',
      storageBody: '<p>b</p>',
    })

    expect(http.sent[0]?.body).toEqual({
      spaceId: '98305',
      status: 'current',
      title: 't',
      body: { representation: 'storage', value: '<p>b</p>' },
    })
  })

  test('an answer without results finds no pages', async () => {
    const http = recordedHttp({
      'GET /wiki/api/v2/pages?space-id=1&title=t&limit=5': { status: 200, body: {} },
    })

    await expect(confluenceAdapter(http).findPages('1', 't')).resolves.toEqual([])
  })
})
