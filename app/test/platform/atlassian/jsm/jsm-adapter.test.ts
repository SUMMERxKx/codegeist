import { describe, expect, test } from 'vitest'
import { jsmAdapter } from '../../../../src/platform/atlassian/jsm/jsm-adapter'
import { recordedHttp } from '../../../fakes/recorded-http'

const page = (start: number) => `GET /rest/servicedeskapi/servicedesk?start=${start}&limit=50`

const desks = (from: number, size: number) =>
  Array.from({ length: size }, (_, index) => ({
    id: String(from + index),
    projectKey: `P${from + index}`,
    projectName: `Project ${from + index}`,
  }))

describe('jsm adapter', () => {
  test('pages until Jira says it is the last page', async () => {
    const http = recordedHttp({
      [page(0)]: { status: 200, body: { isLastPage: false, values: desks(0, 50) } },
      [page(50)]: { status: 200, body: { isLastPage: true, values: desks(50, 2) } },
    })

    await expect(jsmAdapter(http).listServiceDesks(100)).resolves.toHaveLength(52)
  })

  test('an empty page ends paging even when Jira says more may follow', async () => {
    const http = recordedHttp({ [page(0)]: { status: 200, body: { isLastPage: false } } })

    await expect(jsmAdapter(http).listServiceDesks(100)).resolves.toEqual([])
    expect(http.calls).toEqual([page(0)])
  })
})
