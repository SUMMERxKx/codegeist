import { describe, expect, test } from 'vitest'
import {
  approvalChecksPerCall,
  findApprovals,
} from '../../../../src/features/item-types/approval/find'
import { devSite, siteAdmin } from '../../../fakes/dev-site'
import { collectAll } from '../collect-all'
import { collectorFailures } from '../collector-failures'

const me = siteAdmin.accountId

describe('finding requests waiting on the leaver’s approval', () => {
  test('finds a request whose approval still waits on them, linked to it', async () => {
    const site = await devSite()

    const { found } = await collectAll(findApprovals, site, me)

    expect(found).toEqual([
      {
        itemType: 'approval',
        refId: '10501',
        title: 'ITH-6 Access to the payments dashboard',
        url: '/browse/ITH-6',
        context: { key: 'ITH-6' },
      },
    ])
  })

  test('a request they already answered is left out, though Jira’s search still matches it', async () => {
    const site = await devSite()

    const { found } = await collectAll(findApprovals, site, me)

    expect(found.map(({ title }) => title)).not.toContain('ITH-7 New vendor for card payments')
  })

  test('a site without a service project is not searched, and says why', async () => {
    const site = await devSite()
    site.jsm.state.serviceDesks = []

    await expect(collectAll(findApprovals, site, me)).resolves.toEqual({
      found: [],
      skipped: 'NO_SERVICE_PROJECT',
      calls: 1,
    })
  })

  test('a site without Service Management is not searched, and says why', async () => {
    const site = await devSite()
    site.jsm.failNext('listServiceDesks', 'not-visible')

    await expect(collectAll(findApprovals, site, me)).resolves.toMatchObject({
      skipped: 'NO_SERVICE_PROJECT',
    })
  })

  test('nothing matching the search finishes without checking any approvals', async () => {
    const site = await devSite()

    await expect(collectAll(findApprovals, site, '712020:nobody')).resolves.toEqual({
      found: [],
      skipped: null,
      calls: 2,
    })
  })

  test(`approvals are checked ${String(approvalChecksPerCall)} requests per call, across search pages`, async () => {
    const site = await devSite()
    const keys = Array.from({ length: 55 }, (_, index) => `ITH-${String(100 + index)}`)
    site.jira.state.workItems = keys.map((key, index) => ({
      id: String(50000 + index),
      key,
      summary: 'Access',
      projectKey: 'ITH',
      reporter: 'someone-else',
      assignee: null,
      labels: [],
      open: true,
      approvers: [me],
      commentAuthors: [],
      daysSinceUpdate: 0,
    }))
    site.jsm.state.waitingApprovers = Object.fromEntries(
      keys.map((key, index) => [key, index % 2 === 0 ? [me] : []]),
    )

    const { found, calls } = await collectAll(findApprovals, site, me)

    expect(found).toHaveLength(28)
    expect(calls).toBe(1 + 1 + 5 + 1 + 1)
  })

  collectorFailures(findApprovals, (site, failure) => {
    site.jira.failNext('findRequestsAwaitingApprovalBy', failure)
  })

  collectorFailures(findApprovals, (site, failure) => {
    site.jsm.failNext('approversWaiting', failure)
  })
})
