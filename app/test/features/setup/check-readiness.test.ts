import { describe, expect, test } from 'vitest'
import { checkReadiness, type Readiness } from '../../../src/features/setup/check-readiness'
import { migrations } from '../../../src/platform/db/migrations'
import { devSite, siteAdmin, type DevSite } from '../../fakes/dev-site'
import { fakeSchema } from '../../fakes/fake-schema'
import type { Failure } from '../../fakes/failures'

const check = (site: DevSite) => checkReadiness(site, siteAdmin)

const rows = ['confluence', 'teamworkGraph', 'otherUsers', 'serviceProjects', 'database'] as const

const failRow: Record<keyof Readiness, (site: DevSite, failure: Failure) => void> = {
  confluence: (site, failure) => {
    site.confluence.failNext('listSpaces', failure)
  },
  teamworkGraph: (site, failure) => {
    site.graph.failNext('listTeamsOf', failure)
  },
  otherUsers: (site, failure) => {
    site.jira.failNext('listUsers', failure)
  },
  serviceProjects: (site, failure) => {
    site.jsm.failNext('listServiceDesks', failure)
  },
  database: (site, failure) => {
    site.schema.failNext('pendingMigrations', failure)
  },
}

describe('readiness', () => {
  test('the recorded developer site is ready on every row', async () => {
    await expect(check(await devSite())).resolves.toEqual({
      confluence: { state: 'ready', reason: 'CONNECTED', count: 0, names: [] },
      teamworkGraph: { state: 'ready', reason: 'ANSWERS', count: 2, names: [] },
      otherUsers: { state: 'ready', reason: 'FOUND', count: 2, names: [] },
      serviceProjects: { state: 'ready', reason: 'FOUND', count: 1, names: ['IT Help (ITH)'] },
      database: { state: 'ready', reason: 'READY', count: 0, names: [] },
    })
  })

  test.each(rows)('%s fails on its own and every other row stays ready', async (broken) => {
    const site = await devSite()
    failRow[broken](site, 'unavailable')

    const readiness = await check(site)

    expect(readiness[broken]).toEqual({
      state: 'attention',
      reason: 'FAILED',
      code: 'PRODUCT_UNAVAILABLE',
      count: 0,
      names: [],
    })
    for (const row of rows.filter((other) => other !== broken)) {
      expect(readiness[row].state).toBe('ready')
    }
  })

  test.each(rows)('consent needed by %s is passed to Forge, never shown as a row', async (row) => {
    const site = await devSite()
    failRow[row](site, 'consent-required')

    await expect(check(site)).rejects.toMatchObject({ name: 'NEEDS_AUTHENTICATION_ERR' })
  })

  test('a rate limited row says so and keeps the wait', async () => {
    const site = await devSite()
    site.jira.failNext('listUsers', 'rate-limited')

    await expect(check(site)).resolves.toMatchObject({
      otherUsers: { state: 'attention', reason: 'FAILED', code: 'RATE_LIMITED' },
    })
  })

  test('counts only other active people, never the caller, apps, customers or the inactive', async () => {
    const site = await devSite()
    for (const user of site.jira.state.users) {
      if (user.accountId !== siteAdmin.accountId) user.active = false
    }

    await expect(check(site)).resolves.toMatchObject({
      otherUsers: { state: 'attention', reason: 'NONE', count: 0 },
    })
  })

  test('a site with a thousand people or more says at least', async () => {
    const site = await devSite()
    site.jira.state.users = Array.from({ length: 1000 }, (_, index) => ({
      accountId: `712020:person-${index}`,
      displayName: `Person ${index}`,
      email: null,
      accountType: 'atlassian' as const,
      active: true,
    }))

    await expect(check(site)).resolves.toMatchObject({
      otherUsers: { state: 'ready', reason: 'AT_LEAST', count: 1000 },
    })
  })

  test('Confluence not connected is a row to act on, not a failure', async () => {
    const site = await devSite()
    site.confluence.failNext('listSpaces', 'not-connected')

    await expect(check(site)).resolves.toMatchObject({
      confluence: { state: 'attention', reason: 'NOT_CONNECTED' },
    })
  })

  test('a graph that knows no team for the caller is a row to act on', async () => {
    const site = await devSite()
    site.graph.state.teams = {}

    await expect(check(site)).resolves.toMatchObject({
      teamworkGraph: { state: 'attention', reason: 'NO_TEAMS' },
    })
  })

  test('a site with no service project says so', async () => {
    const site = await devSite()
    site.jsm.state.serviceDesks = []

    await expect(check(site)).resolves.toMatchObject({
      serviceProjects: { state: 'attention', reason: 'NONE' },
    })
  })

  test('pending migrations are counted and started again', async () => {
    const schema = fakeSchema(migrations.slice(0, -2).map(({ name }) => name))
    const site = { ...(await devSite()), schema }

    const readiness = await check(site)

    expect(readiness.database).toMatchObject({ state: 'attention', reason: 'SETTING_UP', count: 2 })
    expect(schema.state.starts).toBe(1)
  })

  test('a ready database is not migrated again', async () => {
    const site = await devSite()

    await check(site)

    expect(site.schema.state.starts).toBe(0)
  })
})
