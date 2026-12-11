import { describe, expect, test } from 'vitest'
import { jsmAdapter } from '../../../../src/platform/atlassian/jsm/jsm-adapter'
import type { JsmPort } from '../../../../src/platform/atlassian/jsm/jsm-port'
import { fakeJsm, jsmStateFrom } from '../../../fakes/fake-jsm'
import { expectedError, portFailures } from '../../../fakes/failures'
import { recordedHttp, type HttpFailure } from '../../../fakes/recorded-http'
import site from '../../../recordings/jsm/site.json'

type Subject = { port: JsmPort; failNext: (failure: HttpFailure) => void }

const route = 'GET /rest/servicedeskapi/servicedesk?start=0&limit=50'

const subjects: [string, () => Promise<Subject>][] = [
  [
    'adapter over recorded answers',
    () => {
      const http = recordedHttp(site)
      return Promise.resolve({
        port: jsmAdapter(http),
        failNext: (failure) => {
          http.failNext(route, failure)
        },
      })
    },
  ],
  [
    'stateful fake',
    async () => {
      const fake = fakeJsm(await jsmStateFrom(site))
      return {
        port: fake,
        failNext: (failure) => {
          fake.failNext('listServiceDesks', failure)
        },
      }
    },
  ],
]

describe.each(subjects)('JsmPort contract, %s', (_, make) => {
  test('lists service desks with their project key and name', async () => {
    const { port } = await make()

    await expect(port.listServiceDesks(100)).resolves.toEqual([
      { id: '1', projectKey: 'ITH', projectName: 'IT Help' },
    ])
  })

  test('returns at most the service desks asked for', async () => {
    const { port } = await make()

    await expect(port.listServiceDesks(0)).resolves.toEqual([])
  })

  test.each(portFailures)(
    'listServiceDesks fails with %s like the product does',
    async (failure) => {
      const { port, failNext } = await make()
      failNext(failure)

      await expect(port.listServiceDesks(100)).rejects.toMatchObject(expectedError(failure))
    },
  )
})
