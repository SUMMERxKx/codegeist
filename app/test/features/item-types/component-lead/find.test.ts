import { describe, expect, test, vi } from 'vitest'
import { findComponentLeads } from '../../../../src/features/item-types/component-lead/find'
import { devSite, siteAdmin } from '../../../fakes/dev-site'
import { collectAll } from '../collect-all'
import { collectorFailures } from '../collector-failures'

const me = siteAdmin.accountId

describe('finding components the leaver leads', () => {
  test('finds a component they lead in any project, with its project, linked to the project', async () => {
    const site = await devSite()
    site.jira.state.components.push({ id: '777', name: 'Ledger', projectKey: 'ITH', lead: me })

    const { found } = await collectAll(findComponentLeads, site, me)

    expect(found).toEqual([
      {
        itemType: 'component_lead',
        refId: '777',
        title: 'Ledger',
        url: '/browse/ITH',
        context: { projectKey: 'ITH' },
      },
    ])
  })

  test('components led by others are left out', async () => {
    const site = await devSite()

    await expect(collectAll(findComponentLeads, site, me)).resolves.toMatchObject({ found: [] })
  })

  test('a site with no projects finds nothing in one call', async () => {
    const site = await devSite()
    site.jira.state.projects = []

    await expect(collectAll(findComponentLeads, site, me)).resolves.toEqual({
      found: [],
      skipped: null,
      calls: 1,
    })
  })

  test('every page of components in every page of projects is read', async () => {
    const site = await devSite()
    const projects = Array.from({ length: 52 }, (_, index) => ({
      id: String(40000 + index),
      key: `P${String(index).padStart(2, '0')}`,
      name: `Project ${String(index)}`,
      software: true,
      lead: null,
      blocksApps: false,
      unassignable: [],
    }))
    site.jira.state.projects = projects
    site.jira.state.components = [
      ...Array.from({ length: 60 }, (_, index) => ({
        id: String(index),
        name: `Part ${String(index)}`,
        projectKey: 'P00',
        lead: me,
      })),
      { id: '999', name: 'Last', projectKey: 'P51', lead: me },
    ]

    const { found, calls } = await collectAll(findComponentLeads, site, me)

    expect(found).toHaveLength(61)
    expect(calls).toBe(2 + 53)
  })

  test('an empty page of projects that is not the last moves on to the next page', async () => {
    const site = await devSite()
    site.jira.state.components.push({ id: '777', name: 'Ledger', projectKey: 'PAY', lead: me })
    const listProjects = site.jira.listProjects.bind(site.jira)
    vi.spyOn(site.jira, 'listProjects')
      .mockResolvedValueOnce({ values: [], next: 50 })
      .mockImplementation(() => listProjects(0))

    const { found } = await collectAll(findComponentLeads, site, me)

    expect(found.map(({ refId }) => refId)).toEqual(['777'])
  })

  collectorFailures(findComponentLeads, (site, failure) => {
    site.jira.failNext('listComponentLeads', failure)
  })
})
