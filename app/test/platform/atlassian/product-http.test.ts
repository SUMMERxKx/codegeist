import { describe, expect, test } from 'vitest'
import { productPath } from '../../../src/platform/atlassian/product-http'

describe('product paths', () => {
  test('encode every value put into them', () => {
    expect(productPath`/rest/api/3/issue/${'A/B?x=1'}`).toBe('/rest/api/3/issue/A%2FB%3Fx%3D1')
  })

  test('keep numbers as they are', () => {
    expect(productPath`/rest/api/3/users/search?startAt=${100}`).toBe(
      '/rest/api/3/users/search?startAt=100',
    )
  })
})
