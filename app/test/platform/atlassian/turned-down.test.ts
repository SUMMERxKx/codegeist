import { describe, expect, test } from 'vitest'
import { turnedDown } from '../../../src/platform/atlassian/turned-down'
import { AppError } from '../../../src/shared/errors'

describe('whether a product turned a change down', () => {
  test.each(['NOT_ALLOWED', 'NOT_VISIBLE', 'REFUSED', 'CONFLICT', 'RATE_LIMITED'] as const)(
    '%s means nothing was changed',
    (code) => {
      expect(turnedDown(new AppError(code))).toBe(true)
    },
  )

  test.each([
    ['a product that did not answer', new AppError('PRODUCT_UNAVAILABLE')],
    ['an unknown answer', new AppError('UNKNOWN')],
    ['a lost response', new Error('timed out')],
  ])('%s leaves it open', (_, error) => {
    expect(turnedDown(error)).toBe(false)
  })
})
