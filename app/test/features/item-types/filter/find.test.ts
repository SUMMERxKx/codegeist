import { describe, expect, test } from 'vitest'
import { findFilters } from '../../../../src/features/item-types/filter/find'
import { devSite, siteAdmin } from '../../../fakes/dev-site'
import { collectAll } from '../collect-all'
import { collectorFailures } from '../collector-failures'

const me = siteAdmin.accountId

describe('finding filters the leaver owns', () => {
  test('finds each filter they own, linked to its results', async () => {
    const site = await devSite()
    site.jira.state.filters = [{ id: '10050', name: 'Team filter', owner: me, projectId: null }]

    await expect(collectAll(findFilters, site, me)).resolves.toEqual({
      found: [
        {
          itemType: 'filter',
          refId: '10050',
          title: 'Team filter',
          url: '/issues/?filter=10050',
          context: {},
        },
      ],
      skipped: null,
      calls: 1,
    })
  })

  test('filters owned by others are left out', async () => {
    const site = await devSite()
    site.jira.state.filters = [{ id: '1', name: 'Theirs', owner: 'someone-else', projectId: null }]

    await expect(collectAll(findFilters, site, me)).resolves.toMatchObject({ found: [] })
  })

  test('every page of filters is read', async () => {
    const site = await devSite()
    site.jira.state.filters = Array.from({ length: 101 }, (_, index) => ({
      id: String(index),
      name: `Filter ${String(index)}`,
      owner: me,
      projectId: null,
    }))

    const { found, calls } = await collectAll(findFilters, site, me)

    expect(calls).toBe(3)
    expect(found).toHaveLength(101)
  })

  collectorFailures(findFilters, (site, failure) => {
    site.jira.failNext('findFiltersOwnedBy', failure)
  })
})
