import { describe, expect, test } from 'vitest'
import { findBlockedProjects } from '../../../../src/features/item-types/blocked-project/find'
import { devSite, siteAdmin } from '../../../fakes/dev-site'
import { collectAll } from '../collect-all'
import { collectorFailures } from '../collector-failures'

const me = siteAdmin.accountId

describe('naming Jira projects that block apps', () => {
  test('a site whose data policies block no app asks about no project', async () => {
    const site = await devSite()

    await expect(collectAll(findBlockedProjects, site, me)).resolves.toEqual({
      found: [],
      skipped: null,
      calls: 1,
    })
  })

  test('a project whose data policy blocks apps is named, so it is checked by hand', async () => {
    const site = await devSite()
    const [blocked] = site.jira.state.projects
    if (!blocked) throw new Error('the recordings need a project')
    blocked.blocksApps = true

    await expect(collectAll(findBlockedProjects, site, me)).resolves.toMatchObject({
      found: [
        {
          itemType: 'blocked_project',
          refId: blocked.id,
          title: `${blocked.name} (${blocked.key})`,
          url: `/browse/${blocked.key}`,
          context: { projectKey: blocked.key },
        },
      ],
    })
  })

  test('every page of projects is checked', async () => {
    const site = await devSite()
    site.jira.state.projects = Array.from({ length: 60 }, (_, index) => ({
      id: String(index),
      key: `B${String(index).padStart(2, '0')}`,
      name: `Blocked ${String(index)}`,
      software: false,
      lead: null,
      blocksApps: true,
      unassignable: [],
    }))

    const { found, calls } = await collectAll(findBlockedProjects, site, me)

    expect(found).toHaveLength(60)
    expect(calls).toBe(3)
  })

  collectorFailures(findBlockedProjects, (site, failure) => {
    site.jira.failNext('anyContentBlocked', failure)
  })
})
