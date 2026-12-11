import { describe, expect, test } from 'vitest'
import { findWorkItems } from '../../../../src/features/item-types/work-item/find'
import { devSite, siteAdmin } from '../../../fakes/dev-site'
import { collectAll } from '../collect-all'
import { collectorFailures } from '../collector-failures'

const me = siteAdmin.accountId

describe('finding work items assigned to the leaver', () => {
  test('finds each open work item assigned to them, by key and summary, linked to it', async () => {
    const site = await devSite()
    const mine = site.jira.state.workItems.filter(({ assignee }) => assignee === me)

    const { found } = await collectAll(findWorkItems, site, me)

    expect(found).toEqual(
      mine.map(({ id, key, summary }) => ({
        itemType: 'work_item',
        refId: id,
        title: `${key} ${summary}`,
        url: `/browse/${key}`,
        context: { key },
      })),
    )
    expect(found.length).toBeGreaterThan(0)
  })

  test('done work items and work items assigned to others are left out', async () => {
    const site = await devSite()
    const [first, second] = site.jira.state.workItems.filter(({ assignee }) => assignee === me)
    if (!first || !second) throw new Error('the recordings need two assigned work items')
    first.open = false
    second.assignee = 'someone-else'

    const { found } = await collectAll(findWorkItems, site, me)

    expect(found.map(({ refId }) => refId)).not.toContain(first.id)
    expect(found.map(({ refId }) => refId)).not.toContain(second.id)
  })

  test('someone with nothing assigned has nothing found', async () => {
    const site = await devSite()

    await expect(collectAll(findWorkItems, site, '712020:nobody')).resolves.toEqual({
      found: [],
      skipped: null,
      calls: 1,
    })
  })

  test('a hundred and twenty work items come in three pages, none twice', async () => {
    const site = await devSite()
    site.jira.state.workItems = Array.from({ length: 120 }, (_, index) => ({
      id: String(30000 + index),
      key: `PAY-${String(index + 1)}`,
      summary: 'Item',
      projectKey: 'PAY',
      reporter: me,
      assignee: me,
      labels: [],
      open: true,
      approvers: [],
      commentAuthors: [],
      daysSinceUpdate: 0,
    }))

    const { found, calls } = await collectAll(findWorkItems, site, me)

    expect(calls).toBe(3)
    expect(new Set(found.map(({ refId }) => refId)).size).toBe(120)
  })

  collectorFailures(findWorkItems, (site, failure) => {
    site.jira.failNext('findOpenWorkItemsAssignedTo', failure)
  })
})
