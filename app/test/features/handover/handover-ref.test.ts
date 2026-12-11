import { describe, expect, test } from 'vitest'
import { readHandoverRef } from '../../../src/features/handover/handover-ref'

describe('naming a handover', () => {
  test('a handover is named by its id as digits', () => {
    expect(readHandoverRef({ handoverId: '7205759403792794000' })).toEqual({
      handoverId: '7205759403792794000',
    })
  })

  test.each([
    null,
    {},
    { handoverId: 5 },
    { handoverId: '0' },
    { handoverId: '05' },
    { handoverId: '1'.repeat(20) },
    { handoverId: '1 OR 1' },
  ])('%j is refused', (payload) => {
    expect(() => readHandoverRef(payload)).toThrow(
      expect.objectContaining({ code: 'INVALID_INPUT' }),
    )
  })
})
