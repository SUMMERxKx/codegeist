import { describe, expect, test } from 'vitest'
import { findDashboards } from '../../../../src/features/item-types/dashboard/find'
import { devSite, siteAdmin } from '../../../fakes/dev-site'
import { collectAll } from '../collect-all'
import { collectorFailures } from '../collector-failures'

const me = siteAdmin.accountId

describe('finding dashboards the leaver owns', () => {
  test('finds each dashboard they own, linked to it', async () => {
    const site = await devSite()
    site.jira.state.dashboards = [{ id: '10060', name: 'Team board', owner: me, projectId: null }]

    await expect(collectAll(findDashboards, site, me)).resolves.toMatchObject({
      found: [
        {
          itemType: 'dashboard',
          refId: '10060',
          title: 'Team board',
          url: '/jira/dashboards/10060',
        },
      ],
    })
  })

  test('someone who owns no dashboards has nothing found', async () => {
    const site = await devSite()

    await expect(collectAll(findDashboards, site, '712020:nobody')).resolves.toMatchObject({
      found: [],
    })
  })

  test('every page of dashboards is read', async () => {
    const site = await devSite()
    site.jira.state.dashboards = Array.from({ length: 51 }, (_, index) => ({
      id: String(index),
      name: `Dashboard ${String(index)}`,
      owner: me,
      projectId: null,
    }))

    await expect(collectAll(findDashboards, site, me)).resolves.toMatchObject({ calls: 2 })
  })

  collectorFailures(findDashboards, (site, failure) => {
    site.jira.failNext('findDashboardsOwnedBy', failure)
  })
})
