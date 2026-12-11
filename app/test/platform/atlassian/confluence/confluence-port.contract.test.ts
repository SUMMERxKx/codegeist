import { describe, expect, test } from 'vitest'
import { confluenceAdapter } from '../../../../src/platform/atlassian/confluence/confluence-adapter'
import type { ConfluencePort } from '../../../../src/platform/atlassian/confluence/confluence-port'
import { confluenceStateFrom, fakeConfluence } from '../../../fakes/fake-confluence'
import { expectedError, portFailures } from '../../../fakes/failures'
import { recordedHttp, type HttpFailure } from '../../../fakes/recorded-http'
import site from '../../../recordings/confluence/site.json'

type Subject = { port: ConfluencePort; failNext: (failure: HttpFailure) => void }

const route = 'GET /wiki/api/v2/spaces?limit=1'

const subjects: [string, () => Promise<Subject>][] = [
  [
    'adapter over recorded answers',
    () => {
      const http = recordedHttp(site)
      return Promise.resolve({
        port: confluenceAdapter(http),
        failNext: (failure) => {
          http.failNext(route, failure)
        },
      })
    },
  ],
  [
    'stateful fake',
    async () => {
      const fake = fakeConfluence(await confluenceStateFrom(site, 1))
      return {
        port: fake,
        failNext: (failure) => {
          fake.failNext('listSpaces', failure)
        },
      }
    },
  ],
]

describe.each(subjects)('ConfluencePort contract, %s', (_, make) => {
  test('lists spaces with id, key and name only', async () => {
    const { port } = await make()

    await expect(port.listSpaces(1)).resolves.toEqual([
      { id: '98305', key: 'IT', name: 'IT Operations' },
    ])
  })

  test.each(portFailures)('listSpaces fails with %s like the product does', async (failure) => {
    const { port, failNext } = await make()
    failNext(failure)

    await expect(port.listSpaces(1)).rejects.toMatchObject(expectedError(failure))
  })
})
