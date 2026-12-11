import { describe, expect, test } from 'vitest'
import { systemClock } from '../../src/shared/clock'

describe('system clock', () => {
  test('tells the time in milliseconds since the epoch', () => {
    const before = Date.now()

    expect(systemClock.now()).toBeGreaterThanOrEqual(before)
  })
})
