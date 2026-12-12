import { describe, expect, test } from 'vitest'
import { readRequestRef } from '../../../src/features/request/request-ref'

describe('reading a request key', () => {
  test('accepts a Jira work item key', () => {
    expect(readRequestRef({ requestKey: 'ITH-5' })).toEqual({ requestKey: 'ITH-5' })
    expect(readRequestRef({ requestKey: 'IT_HELP2-12034' })).toEqual({
      requestKey: 'IT_HELP2-12034',
    })
  })

  test('refuses anything that is not a work item key', () => {
    for (const payload of [
      null,
      {},
      { requestKey: 5 },
      { requestKey: '' },
      { requestKey: 'ith-5' },
      { requestKey: '5-ITH' },
      { requestKey: 'ITH-0' },
      { requestKey: 'ITH-5/comment' },
      { requestKey: 'ITH-5 ' },
    ]) {
      expect(() => readRequestRef(payload)).toThrow(
        expect.objectContaining({ code: 'INVALID_INPUT' }),
      )
    }
  })
})
