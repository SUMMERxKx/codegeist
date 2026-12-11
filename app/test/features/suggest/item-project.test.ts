import { describe, expect, test } from 'vitest'
import { itemProject } from '../../../src/features/suggest/item-project'
import type { StoredItem } from '../../../src/platform/db/items-port'

const item = (itemType: StoredItem['itemType'], context: StoredItem['context']): StoredItem => ({
  id: '1',
  itemType,
  product: 'jira',
  mode: 'auto',
  refId: '10',
  title: 't',
  url: null,
  context,
  included: true,
  successor: null,
  chosenBy: null,
  note: null,
  status: 'planned',
  reason: null,
})

describe('the project an item belongs to', () => {
  test.each(['project_lead', 'component_lead', 'release_driver'] as const)(
    'a %s names its project',
    (itemType) => {
      expect(itemProject(item(itemType, { projectKey: 'PAY' }))).toBe('PAY')
      expect(itemProject(item(itemType, {}))).toBeNull()
    },
  )

  test('a work item belongs to the project its key starts with', () => {
    expect(itemProject(item('work_item', { key: 'PAY_2-41' }))).toBe('PAY_2')
    expect(itemProject(item('work_item', { key: 'not a key' }))).toBeNull()
    expect(itemProject(item('work_item', {}))).toBeNull()
  })

  test('filters, dashboards and pages belong to no one project', () => {
    expect(itemProject(item('filter', { projectKey: 'PAY' }))).toBeNull()
    expect(itemProject(item('page', { key: 'PAY-1' }))).toBeNull()
  })
})
