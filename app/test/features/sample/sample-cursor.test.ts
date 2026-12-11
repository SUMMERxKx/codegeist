import { describe, expect, test } from 'vitest'
import { readSampleCursor } from '../../../src/features/sample/sample-cursor'

describe('reading the saved sample place', () => {
  test.each([undefined, null, {}, { version: 2, job: 'make' }, { version: 1, job: 'scan' }])(
    '%o is not a sample place',
    (saved) => {
      expect(readSampleCursor(saved)).toBeUndefined()
    },
  )

  test('a remove saved by version 3.0 or 3.1 reads with no start time and no refusals', () => {
    expect(
      readSampleCursor({ version: 1, job: 'remove', plan: null, total: 9, kept: 2, notVisible: 0 }),
    ).toMatchObject({ job: 'remove', total: 9, since: 0, refused: [] })
  })
})
