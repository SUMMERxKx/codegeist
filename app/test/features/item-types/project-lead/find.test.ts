import { describe, expect, test } from 'vitest'
import { findProjectLeads } from '../../../../src/features/item-types/project-lead/find'
import { devSite, siteAdmin } from '../../../fakes/dev-site'
import { collectAll } from '../collect-all'
import { collectorFailures } from '../collector-failures'

const me = siteAdmin.accountId

const project = (index: number, lead: string | null) => ({
  id: String(20000 + index),
  key: `P${String(index).padStart(3, '0')}`,
  name: `Project ${String(index)}`,
  software: true,
  lead,
  blocksApps: false,
  unassignable: [],
})

describe('finding projects the leaver leads', () => {
  test('finds a project they lead, named with its key and linked to it', async () => {
    const site = await devSite()
    const [led] = site.jira.state.projects
    if (!led) throw new Error('the recordings need a project')
    led.lead = me

    const { found } = await collectAll(findProjectLeads, site, me)

    expect(found).toEqual([
      {
        itemType: 'project_lead',
        refId: led.id,
        title: `${led.name} (${led.key})`,
        url: `/browse/${led.key}`,
        context: { projectKey: led.key },
      },
    ])
  })

  test('projects led by others or by nobody are left out', async () => {
    const site = await devSite()
    site.jira.state.projects = [project(1, 'someone-else'), project(2, null)]

    await expect(collectAll(findProjectLeads, site, me)).resolves.toMatchObject({ found: [] })
  })

  test('a site with no projects finds nothing', async () => {
    const site = await devSite()
    site.jira.state.projects = []

    await expect(collectAll(findProjectLeads, site, me)).resolves.toEqual({
      found: [],
      skipped: null,
      calls: 1,
    })
  })

  test('every page of projects is read', async () => {
    const site = await devSite()
    site.jira.state.projects = Array.from({ length: 70 }, (_, index) => project(index, me))

    const { found, calls } = await collectAll(findProjectLeads, site, me)

    expect(calls).toBe(2)
    expect(found).toHaveLength(70)
  })

  collectorFailures(findProjectLeads, (site, failure) => {
    site.jira.failNext('listProjects', failure)
  })
})
