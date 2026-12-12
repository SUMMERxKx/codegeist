import { describe, expect, test } from 'vitest'
import { readPageCursor } from '../../../src/features/page/page-cursor'

describe('the page writer’s saved place', () => {
  test('reads back a place it saved', () => {
    expect(readPageCursor({ version: 1, stage: 'write' })).toEqual({ version: 1, stage: 'write' })
  })

  test.each([null, undefined, {}, { version: 2, stage: 'write' }, { version: 1, stage: 'apply' }])(
    'reads %j as no place, so the write starts again',
    (saved) => {
      expect(readPageCursor(saved)).toBeUndefined()
    },
  )
})
