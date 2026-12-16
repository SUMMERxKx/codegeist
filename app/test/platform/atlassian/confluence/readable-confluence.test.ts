import { describe, expect, test } from 'vitest'
import type { ConfluenceReadRef } from '../../../../src/platform/atlassian/confluence/confluence-port'
import { readableConfluence } from '../../../../src/platform/atlassian/confluence/readable-confluence'
import { productPath } from '../../../../src/platform/atlassian/product-http'
import { recordedHttp } from '../../../fakes/recorded-http'

const searchFor = (ids: string) =>
  `GET ${productPath`/wiki/rest/api/search?cql=${`id IN (${ids})`}&limit=${100}`}`

const contentRefs = (ids: string[]): ConfluenceReadRef[] =>
  ids.map((id) => ({ kind: 'content', id }))

const contentPage = (ids: string[], next?: string) => ({
  status: 200,
  body: {
    results: ids.map((id) => ({ content: { id } })),
    ...(next === undefined ? {} : { _links: { next } }),
  },
})

describe('what the caller sees in Confluence now', () => {
  test('follows a search that Confluence splits over pages', async () => {
    const first = searchFor('"1", "2"')
    const http = recordedHttp({
      [first]: contentPage(['1'], '/rest/api/search?cql=x&cursor=abc'),
      [`${first}&cursor=abc`]: contentPage(['2']),
    })

    await expect(readableConfluence(http, contentRefs(['1', '2']))).resolves.toEqual([
      'content/1',
      'content/2',
    ])
  })

  test.each([
    ['names no cursor', contentPage(['1'], '/rest/api/search?cql=x')],
    ['is empty', contentPage([], '/rest/api/search?cql=x&cursor=abc')],
  ])('a next page that %s is not taken as the end', async (_, answer) => {
    const http = recordedHttp({ [searchFor('"1", "2"')]: answer })

    await expect(readableConfluence(http, contentRefs(['1', '2']))).rejects.toMatchObject({
      code: 'PRODUCT_UNAVAILABLE',
    })
  })

  test('quotes an id so it cannot change the search', async () => {
    const http = recordedHttp({ [searchFor('"1\\") OR (type = page"')]: { status: 200, body: {} } })

    await expect(readableConfluence(http, contentRefs(['1") OR (type = page']))).resolves.toEqual(
      [],
    )
  })
})
