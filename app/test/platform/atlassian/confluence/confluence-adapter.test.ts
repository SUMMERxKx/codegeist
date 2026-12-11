import { describe, expect, test } from 'vitest'
import { confluenceAdapter } from '../../../../src/platform/atlassian/confluence/confluence-adapter'
import { recordedHttp } from '../../../fakes/recorded-http'

describe('confluence adapter', () => {
  test('an answer without results lists no spaces', async () => {
    const http = recordedHttp({ 'GET /wiki/api/v2/spaces?limit=1': { status: 200, body: {} } })

    await expect(confluenceAdapter(http).listSpaces(1)).resolves.toEqual([])
  })
})
