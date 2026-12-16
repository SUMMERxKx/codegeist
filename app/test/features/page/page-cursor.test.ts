import { describe, expect, test } from 'vitest'
import { readPageCursor } from '../../../src/features/page/page-cursor'

describe('the page writer’s saved place', () => {
  test('reads back a place it saved', () => {
    const saved = {
      version: 2,
      stage: 'write',
      written: { pageId: '9', plan: 'abc', count: 1 },
    } as const

    expect(readPageCursor(saved)).toEqual(saved)
    expect(readPageCursor({ version: 2, stage: 'note' })).toEqual({
      version: 2,
      stage: 'note',
      written: null,
    })
  })

  test.each([null, undefined, {}, { version: 1, stage: 'write' }, { version: 2, stage: 'apply' }])(
    'reads %j as no place, so the write starts again',
    (saved) => {
      expect(readPageCursor(saved)).toBeUndefined()
    },
  )
})
