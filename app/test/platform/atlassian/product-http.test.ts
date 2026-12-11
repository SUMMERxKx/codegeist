import { describe, expect, test } from 'vitest'
import {
  errorForAnswer,
  productPath,
  type ProductAnswer,
} from '../../../src/platform/atlassian/product-http'

const answer = (status: number, headers: Record<string, string> = {}): ProductAnswer => ({
  status,
  header: (name) => headers[name] ?? null,
  json: () => Promise.resolve({}),
})

describe('product http', () => {
  test('product paths encode every value put into them', () => {
    expect(productPath`/rest/api/3/issue/${'A/B?x=1'}`).toBe('/rest/api/3/issue/A%2FB%3Fx%3D1')
  })

  test.each([
    [401, 'NOT_ALLOWED'],
    [403, 'NOT_ALLOWED'],
    [404, 'NOT_VISIBLE'],
    [429, 'RATE_LIMITED'],
    [500, 'PRODUCT_UNAVAILABLE'],
    [503, 'PRODUCT_UNAVAILABLE'],
    [400, 'UNKNOWN'],
  ])('status %i becomes %s', (status, code) => {
    expect(errorForAnswer(answer(status)).code).toBe(code)
  })

  test('a Retry-After that is not a number of seconds is ignored', () => {
    expect(
      errorForAnswer(answer(429, { 'Retry-After': 'Wed, 21 Oct 2026 07:28:00 GMT' }))
        .retryAfterSeconds,
    ).toBeUndefined()
  })
})
