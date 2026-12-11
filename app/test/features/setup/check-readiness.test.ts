import { describe, expect, test } from 'vitest'
import { checkReadiness, type ReadinessPorts } from '../../../src/features/setup/check-readiness'
import { AppError } from '../../../src/shared/errors'
import { fakeConfluence } from '../../fakes/fake-confluence'
import { fakeGraph } from '../../fakes/fake-graph'
import { fakeJira } from '../../fakes/fake-jira'
import { fakeJsm } from '../../fakes/fake-jsm'
import { fakeSchema } from '../../fakes/fake-schema'
import confluenceSite from '../../recordings/confluence/site.json'
import teamsOfUser from '../../recordings/graph/teams-of-user.json'
import jiraSite from '../../recordings/jira/site.json'
import jsmSite from '../../recordings/jsm/site.json'

const notConnectedError = new AppError('PRODUCT_NOT_CONNECTED')
const caller = { accountId: '712020:aaaaaaaa-0000-4000-8000-000000000001' }

const devSite = () => ({
  jira: fakeJira(jiraSite),
  jsm: fakeJsm(jsmSite),
  confluence: fakeConfluence(confluenceSite),
  graph: fakeGraph(teamsOfUser),
  schema: fakeSchema(),
})

const check = (ports: ReadinessPorts) => checkReadiness(ports, caller)

describe('readiness', () => {
  test('a ready developer site is ready on every line', async () => {
    const readiness = await check(devSite())

    expect(readiness).toEqual({
      confluence: { state: 'ready', reason: 'CONNECTED', count: 0, names: [] },
      teamworkGraph: { state: 'ready', reason: 'ANSWERS', count: 2, names: [] },
      otherUsers: { state: 'ready', reason: 'FOUND', count: 2, names: [] },
      serviceProjects: { state: 'ready', reason: 'FOUND', count: 1, names: ['IT Help (ITH)'] },
      database: { state: 'ready', reason: 'READY', count: 0, names: [] },
    })
  })

  test('counts only other active people, never the caller, apps, customers or the inactive', async () => {
    const site = devSite()
    site.jira.http.failNext('GET /rest/api/3/users/search?startAt=0&maxResults=100', {
      status: 200,
      body: [
        { accountId: caller.accountId, accountType: 'atlassian', active: true },
        { accountId: '712020:gone', accountType: 'atlassian', active: false },
        { accountId: '557058:bot', accountType: 'app', active: true },
        { accountId: 'qm:customer', accountType: 'customer', active: true },
      ],
    })

    await expect(check(site)).resolves.toMatchObject({
      otherUsers: { state: 'attention', reason: 'NONE' },
    })
  })

  test('Confluence not connected is a line to act on, not a failed check', async () => {
    const site = devSite()
    const notConnected = { ...site.confluence, listSpaces: () => Promise.reject(notConnectedError) }

    await expect(check({ ...site, confluence: notConnected })).resolves.toMatchObject({
      confluence: { state: 'attention', reason: 'NOT_CONNECTED' },
    })
  })

  test('a Teamwork Graph failure leaves the other lines ready', async () => {
    const site = devSite()
    site.graph.failNext({ status: 500 })

    const readiness = await check(site)

    expect(readiness.teamworkGraph).toMatchObject({
      state: 'attention',
      reason: 'FAILED',
      code: 'PRODUCT_UNAVAILABLE',
    })
    expect(readiness.confluence.state).toBe('ready')
    expect(readiness.database.state).toBe('ready')
  })

  test('a graph that knows no team for the caller is a line to act on', async () => {
    const site = devSite()
    site.graph.failNext({ status: 200, body: { data: { atlassianUserInTeams: { edges: [] } } } })

    await expect(check(site)).resolves.toMatchObject({
      teamworkGraph: { state: 'attention', reason: 'NO_TEAMS' },
    })
  })

  test('a site with no service project says so', async () => {
    const site = devSite()
    site.jsm.http.failNext('GET /rest/servicedeskapi/servicedesk?start=0&limit=50', {
      status: 200,
      body: { isLastPage: true, values: [] },
    })

    await expect(check(site)).resolves.toMatchObject({
      serviceProjects: { state: 'attention', reason: 'NONE' },
    })
  })

  test('pending migrations are started and counted', async () => {
    const schema = fakeSchema(['v008_add_handover_open_leaver', 'v009_index_handover_open_leaver'])

    const readiness = await check({ ...devSite(), schema })

    expect(readiness.database).toMatchObject({ state: 'attention', reason: 'SETTING_UP', count: 2 })
    expect(schema.starts).toBe(1)
  })

  test('a consent request from Forge is not swallowed into a line', async () => {
    const site = devSite()
    const consent = Object.assign(new Error('Authentication Required'), {
      name: 'NEEDS_AUTHENTICATION_ERR',
    })
    const needsConsent = { ...site.jsm, listServiceDesks: () => Promise.reject(consent) }

    await expect(check({ ...site, jsm: needsConsent })).rejects.toBe(consent)
  })
})
