import { describe, expect, test } from 'vitest'
import { findRequests } from '../../../../src/features/item-types/request/find'
import { devSite, siteAdmin } from '../../../fakes/dev-site'
import { collectAll } from '../collect-all'
import { collectorFailures } from '../collector-failures'

const me = siteAdmin.accountId

describe('finding open requests the leaver raised', () => {
  test('finds each open request they raised in a service project, linked to it', async () => {
    const site = await devSite()

    await expect(collectAll(findRequests, site, me)).resolves.toEqual({
      found: [
        {
          itemType: 'request',
          refId: '10500',
          title: 'ITH-5 Laptop for a new starter',
          url: '/browse/ITH-5',
          context: { key: 'ITH-5' },
        },
      ],
      skipped: null,
      calls: 2,
    })
  })

  test('the offboarding request from the sample is found once raised', async () => {
    const site = await devSite()
    site.jira.addRequest('ITH', 'Offboarding: Priya Shah')

    const { found } = await collectAll(findRequests, site, me)

    expect(found.map(({ title }) => title)).toContainEqual(
      expect.stringContaining('Offboarding: Priya Shah'),
    )
  })

  test('a site without a service project is not searched, and says why', async () => {
    const site = await devSite()
    site.jsm.state.serviceDesks = []

    await expect(collectAll(findRequests, site, me)).resolves.toMatchObject({
      skipped: 'NO_SERVICE_PROJECT',
    })
  })

  test('every page of requests is read', async () => {
    const site = await devSite()
    site.jira.state.workItems = Array.from({ length: 51 }, (_, index) => ({
      id: String(60000 + index),
      key: `ITH-${String(index)}`,
      summary: 'Help',
      projectKey: 'ITH',
      reporter: me,
      assignee: null,
      labels: [],
      open: true,
      approvers: [],
      commentAuthors: [],
      daysSinceUpdate: 0,
    }))

    await expect(collectAll(findRequests, site, me)).resolves.toMatchObject({ calls: 3 })
  })

  collectorFailures(findRequests, (site, failure) => {
    site.jira.failNext('findOpenRequestsReportedBy', failure)
  })

  test('a service desk list that fails for another reason is passed on', async () => {
    const site = await devSite()
    site.jsm.failNext('listServiceDesks', 'rate-limited')

    await expect(collectAll(findRequests, site, me)).rejects.toMatchObject({
      code: 'RATE_LIMITED',
    })
  })
})
