import { describe, expect, test } from 'vitest'
import { collectorNames } from '../../../src/features/scan/collectors'
import { freshScanCursor, readScanCursor } from '../../../src/features/scan/scan-cursor'

describe('the scan cursor', () => {
  test('a fresh scan waits on every search, in order, from its first page', () => {
    const { runs } = freshScanCursor()

    expect(runs.map(({ collector }) => collector)).toEqual(collectorNames)
    expect(runs.every(({ state, skippedFor }) => state === 'waiting' && skippedFor === null)).toBe(
      true,
    )
  })

  test('the searches run Jira first, then Confluence, then Service Management, then blocked places', () => {
    expect(collectorNames).toEqual([
      'project_leads',
      'component_leads',
      'release_drivers',
      'work_items',
      'filters',
      'dashboards',
      'confluence_content',
      'space_owners',
      'approvals',
      'requests',
      'blocked_projects',
      'blocked_spaces',
    ])
  })

  test.each([undefined, null, {}, { version: 2, runs: [] }, { version: 1, runs: 'x' }])(
    'a saved cursor it does not know, %j, reads as none',
    (saved) => {
      expect(readScanCursor(saved)).toBeUndefined()
    },
  )

  test('a saved cursor reads back as it was saved', () => {
    const saved = JSON.parse(JSON.stringify(freshScanCursor())) as unknown

    expect(readScanCursor(saved)).toEqual(freshScanCursor())
  })
})
