import { describe, expect, test } from 'vitest'
import { isAccountId } from '../../../src/features/handover/account-id'

describe('account ids', () => {
  test.each(['712020:aaaaaaaa-0000-4000-8000-000000000001', '5b10a2844c20165700ede21g', 'qm:a_b'])(
    '%s is an account id',
    (value) => {
      expect(isAccountId(value)).toBe(true)
    },
  )

  test.each(['unknown', '', 'a"b', 'a b', 'x'.repeat(129), 7, null])('%j is not', (value) => {
    expect(isAccountId(value)).toBe(false)
  })
})
