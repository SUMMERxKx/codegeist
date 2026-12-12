import { describe, expect, test, vi } from 'vitest'
import { getPlan } from '../../../src/features/handover/get-plan'
import { scanAgain } from '../../../src/features/scan/scan-again'
import { scanHandover } from '../../../src/features/scan/scan-handover'
import { suggestStepKey } from '../../../src/features/suggest/suggest-cursor'
import { checkedPerItem } from '../../../src/features/suggest/pick-successors'
import { teammateLimit } from '../../../src/features/suggest/team-evidence'
import { leaseMs, sliceBudgetMs } from '../../../src/platform/steps/run-slice'
import { devSite, siteAdmin } from '../../fakes/dev-site'
import { rateLimitSeconds } from '../../fakes/failures'
import { makeSlice, readySite, untilSettled } from '../sample/sample-site'
import {
  ana,
  appAccount,
  customer,
  everySuggestion,
  me,
  payOne,
  payTwo,
  sam,
  scannedFor,
  suggestAll,
  suggestedPeople,
  suggestionsFor,
  suggestSlice,
  tom,
  withoutGraph,
  workItem,
} from './suggest-site'

const commented = (count: number) => ({
  kind: 'commented',
  source: 'jira',
  points: Math.min(9, 3 * count),
  count,
  place: null,
})
const edited = (count: number) => ({
  kind: 'edited',
  source: 'confluence',
  points: Math.min(9, 3 * count),
  count,
  place: null,
})
const sameTeam = { kind: 'same_team', source: 'teamwork_graph', points: 4, count: 0, place: null }
const leadsPay = { kind: 'leads_project', source: 'jira', points: 3, count: 0, place: 'PAY' }
const activeInPay = { kind: 'active_in_project', source: 'jira', points: 2, count: 0, place: 'PAY' }
const fallback = { kind: 'default_successor', source: 'handover', points: 0, count: 0, place: null }

describe('suggesting successors, from each source of evidence', () => {
  test('people who commented on a work item are ranked by their evidence, with each reason', async () => {
    const site = await devSite()
    const handover = await scannedFor(site)

    await expect(suggestSlice(site, handover.id)).resolves.toMatchObject({ state: 'done' })

    expect(suggestionsFor(site, handover.id, 'work_item', payOne)).toEqual([
      { accountId: sam, score: 9, reasons: [commented(2), leadsPay] },
      { accountId: ana, score: 7, reasons: [sameTeam, commented(1)] },
    ])
  })

  test('people who edited a page are suggested for it, with the edits counted', async () => {
    const site = await devSite()
    const page = site.confluence.state.pages.find(({ id }) => id === '200001')
    if (!page) throw new Error('The recorded page is missing')
    page.owner = me
    withoutGraph(site)
    const handover = await scannedFor(site)

    await suggestAll(site, handover.id)

    expect(suggestionsFor(site, handover.id, 'page', '200001')).toEqual([
      { accountId: ana, score: 6, reasons: [edited(2)] },
      { accountId: sam, score: 3, reasons: [edited(1)] },
    ])
  })

  test('touches count three points each, up to nine', async () => {
    const site = await devSite()
    workItem(site, payTwo).commentAuthors = Array.from({ length: 5 }, () => sam)
    withoutGraph(site)
    const handover = await scannedFor(site)

    await suggestAll(site, handover.id)

    expect(suggestionsFor(site, handover.id, 'work_item', payTwo)[0]).toEqual({
      accountId: sam,
      score: 12,
      reasons: [commented(5), leadsPay],
    })
  })

  test('the most active people in the item’s project count, and so does its lead', async () => {
    const site = await devSite()
    withoutGraph(site)
    site.jira.state.projects = site.jira.state.projects.map((project) =>
      project.key === 'PAY' ? { ...project, lead: null } : project,
    )
    workItem(site, payOne).commentAuthors = []
    site.jira.state.workItems.push(
      ...[ana, ana, sam, tom].map((assignee, index) => ({
        ...workItem(site, payTwo),
        id: String(40000 + index),
        key: `PAY-${String(400 + index)}`,
        assignee,
        reporter: assignee,
        open: false,
      })),
    )
    const handover = await scannedFor(site)

    await suggestAll(site, handover.id)

    expect(suggestionsFor(site, handover.id, 'work_item', payTwo)).toEqual([
      { accountId: sam, score: 2, reasons: [activeInPay] },
      { accountId: ana, score: 2, reasons: [activeInPay] },
    ])
  })

  test('the project the leaver leads suggests the people active in it, not its lead', async () => {
    const site = await devSite()
    withoutGraph(site)
    site.jira.state.projects = site.jira.state.projects.map((project) =>
      project.key === 'PAY' ? { ...project, lead: me } : project,
    )
    workItem(site, payTwo).assignee = ana
    const handover = await scannedFor(site)

    await suggestAll(site, handover.id)

    expect(suggestionsFor(site, handover.id, 'project_lead', '10000')).toEqual([
      { accountId: ana, score: 2, reasons: [activeInPay] },
    ])
  })

  test('people who share a Teamwork Graph team with the leaver are suggested for every item', async () => {
    const site = await devSite()
    const handover = await scannedFor(site)

    await suggestAll(site, handover.id)

    expect(suggestionsFor(site, handover.id, 'dashboard', '10060')).toEqual([
      { accountId: ana, score: 4, reasons: [sameTeam] },
    ])
    expect(suggestionsFor(site, handover.id, 'whiteboard', '98400')).toEqual([
      { accountId: ana, score: 4, reasons: [sameTeam] },
    ])
  })

  test('an item gets its top suggestion and at most two alternatives', async () => {
    const site = await devSite()
    site.jira.state.users.push(
      ...['5', '6'].map((n) => ({
        accountId: `712020:aaaaaaaa-0000-4000-8000-00000000000${n}`,
        displayName: `Person ${n}`,
        email: null,
        accountType: 'atlassian' as const,
        active: true,
      })),
    )
    workItem(site, payOne).commentAuthors = [
      '712020:aaaaaaaa-0000-4000-8000-000000000005',
      '712020:aaaaaaaa-0000-4000-8000-000000000006',
      '712020:aaaaaaaa-0000-4000-8000-000000000006',
    ]
    const handover = await scannedFor(site)

    await suggestAll(site, handover.id)

    expect(suggestedPeople(site, handover.id, 'work_item', payOne)).toEqual([
      '712020:aaaaaaaa-0000-4000-8000-000000000006',
      ana,
      sam,
    ])
  })

  test('checklist items that take no successor get no suggestion', async () => {
    const site = await devSite()
    const handover = await scannedFor(site)

    await suggestAll(site, handover.id)

    expect(suggestedPeople(site, handover.id, 'request', '10500')).toEqual([])
    expect(suggestedPeople(site, handover.id, 'approval', '10501')).toEqual([])
  })
})

describe('the successor checks', () => {
  test('never suggests the leaver, even when they have the most evidence', async () => {
    const site = await devSite()
    workItem(site, payOne).commentAuthors = [me, me, me]
    const handover = await scannedFor(site)

    await suggestAll(site, handover.id)

    expect(everySuggestion(site, handover.id).join('\n')).not.toContain(me)
  })

  test('never suggests a deactivated person, an app, a customer or an unknown account', async () => {
    const site = await devSite()
    withoutGraph(site)
    site.jira.state.projects = site.jira.state.projects.map((project) => ({
      ...project,
      lead: null,
    }))
    workItem(site, payOne).commentAuthors = [tom, tom, appAccount, customer, '712020:gone']
    const handover = await scannedFor(site)

    await suggestAll(site, handover.id)

    expect(suggestedPeople(site, handover.id, 'work_item', payOne)).toEqual([])
  })

  test('never suggests someone who is leaving too', async () => {
    const site = await devSite()
    await site.handovers.start({
      leaverAccountId: sam,
      leaverName: 'Sam Okafor',
      startedBy: me,
      source: 'admin_page',
      requestKey: null,
    })
    const handover = await scannedFor(site)

    await suggestAll(site, handover.id)

    expect(everySuggestion(site, handover.id).join('\n')).not.toContain(sam)
  })

  test('never suggests someone who cannot be assigned work in the item’s project', async () => {
    const site = await devSite()
    site.jira.state.projects = site.jira.state.projects.map((project) =>
      project.key === 'PAY' ? { ...project, unassignable: [sam] } : project,
    )
    const handover = await scannedFor(site)

    await suggestAll(site, handover.id)

    expect(suggestedPeople(site, handover.id, 'work_item', payOne)).toEqual([ana])
  })

  test('never suggests someone for a filter when they own a filter of that name', async () => {
    const site = await devSite()
    const handover = await scannedFor(site)
    const filter = site.items.state.rows.find(({ itemType }) => itemType === 'filter')
    if (!filter) throw new Error('The recorded filter is missing')
    site.jira.state.filters.push({
      id: '777',
      name: filter.title.toUpperCase(),
      owner: ana,
      projectId: null,
    })

    await suggestAll(site, handover.id)

    expect(suggestedPeople(site, handover.id, 'filter', filter.refId)).not.toContain(ana)
    expect(suggestedPeople(site, handover.id, 'dashboard', '10060')).toEqual([ana])
  })

  test(`only the ${String(checkedPerItem)} strongest candidates are checked for one item`, async () => {
    const site = await devSite()
    const getUser = vi.spyOn(site.jira, 'getUser')
    workItem(site, payOne).commentAuthors = Array.from(
      { length: 20 },
      (_, index) => `712020:inactive-${String(index)}`,
    )
    withoutGraph(site)
    const handover = await scannedFor(site)
    getUser.mockClear()

    await suggestAll(site, handover.id)

    const checkedForPayOne = getUser.mock.calls.filter(([id]) => id.startsWith('712020:inactive'))
    expect(checkedForPayOne.length).toBeLessThanOrEqual(checkedPerItem)
  })
})

describe('when Teamwork Graph cannot help', () => {
  test('Teamwork Graph failing is not a failure: suggestions use Jira and Confluence', async () => {
    const site = await devSite()
    site.graph.failNext('listTeamsOf', 'unavailable')
    const handover = await scannedFor(site)

    await expect(suggestAll(site, handover.id)).resolves.toContainEqual(
      expect.objectContaining({ state: 'done' }),
    )

    expect(suggestionsFor(site, handover.id, 'work_item', payOne)).toEqual([
      { accountId: sam, score: 9, reasons: [commented(2), leadsPay] },
      { accountId: ana, score: 3, reasons: [commented(1)] },
    ])
    await expect(getPlan(site, siteAdmin, { handoverId: handover.id })).resolves.toMatchObject({
      suggest: { finished: true, team: 'unavailable' },
    })
  })

  test.each(['rate-limited', 'not-allowed', 'not-visible'] as const)(
    'Teamwork Graph answering %s while reading a team leaves the team signal out',
    async (failure) => {
      const site = await devSite()
      site.graph.failNext('listTeamMembers', failure)
      const handover = await scannedFor(site)

      await suggestAll(site, handover.id)

      expect(everySuggestion(site, handover.id).join('\n')).not.toContain('same_team')
      await expect(getPlan(site, siteAdmin, { handoverId: handover.id })).resolves.toMatchObject({
        suggest: { team: 'unavailable' },
      })
    },
  )

  test('a graph that answers but knows no team is empty, not unavailable', async () => {
    const site = await devSite()
    site.graph.state.teams = {}
    const handover = await scannedFor(site)

    await suggestAll(site, handover.id)

    await expect(getPlan(site, siteAdmin, { handoverId: handover.id })).resolves.toMatchObject({
      suggest: { finished: true, team: 'none' },
    })
  })

  test('teams whose only member is the leaver are no team at all', async () => {
    const site = await devSite()
    site.graph.state.teams = { 'team-1': [me] }
    const handover = await scannedFor(site)

    await suggestAll(site, handover.id)

    await expect(getPlan(site, siteAdmin, { handoverId: handover.id })).resolves.toMatchObject({
      suggest: { team: 'none' },
    })
  })

  test(`teammates are read team by team, up to ${String(teammateLimit)} people`, async () => {
    const site = await devSite()
    site.graph.state.teams = Object.fromEntries(
      Array.from({ length: 6 }, (_, team) => [
        `team-${String(team)}`,
        [me, ...Array.from({ length: 25 }, (__, n) => `712020:t${String(team)}-${String(n)}`)],
      ]),
    )
    const listTeamMembers = vi.spyOn(site.graph, 'listTeamMembers')
    const handover = await scannedFor(site)

    await suggestAll(site, handover.id)

    expect(listTeamMembers).toHaveBeenCalledTimes(4)
  })

  test('an error that is not Atlassian’s answer, such as missing consent, is passed on', async () => {
    const site = await devSite()
    site.graph.failNext('listTeamsOf', 'consent-required')
    const handover = await scannedFor(site)

    await expect(suggestSlice(site, handover.id)).rejects.toMatchObject({
      name: 'NEEDS_AUTHENTICATION_ERR',
    })
  })
})

describe('the default successor', () => {
  test('items with no evidence suggest the person with the most evidence across the handover', async () => {
    const site = await devSite()
    withoutGraph(site)
    const handover = await scannedFor(site)

    await suggestAll(site, handover.id)

    expect(suggestionsFor(site, handover.id, 'dashboard', '10060')).toEqual([
      { accountId: sam, score: 0, reasons: [fallback] },
    ])
    expect(suggestionsFor(site, handover.id, 'whiteboard', '98400')).toEqual([
      { accountId: sam, score: 0, reasons: [fallback] },
    ])
  })

  test('the default successor must pass the checks for each item, or the next one is used', async () => {
    const site = await devSite()
    withoutGraph(site)
    const handover = await scannedFor(site)
    const filter = site.items.state.rows.find(({ itemType }) => itemType === 'filter')
    if (!filter) throw new Error('The recorded filter is missing')
    site.jira.state.filters.push({ id: '778', name: filter.title, owner: sam, projectId: null })

    await suggestAll(site, handover.id)

    expect(suggestionsFor(site, handover.id, 'filter', filter.refId)).toEqual([
      { accountId: ana, score: 0, reasons: [fallback] },
    ])
  })

  test('when no default successor passes an item’s checks, that item has no suggestion', async () => {
    const site = await devSite()
    withoutGraph(site)
    const handover = await scannedFor(site)
    const filter = site.items.state.rows.find(({ itemType }) => itemType === 'filter')
    if (!filter) throw new Error('The recorded filter is missing')
    site.jira.state.filters.push(
      ...[sam, ana].map((owner, index) => ({
        id: String(780 + index),
        name: filter.title,
        owner,
        projectId: null,
      })),
    )

    await suggestAll(site, handover.id)

    expect(suggestionsFor(site, handover.id, 'filter', filter.refId)).toEqual([])
  })

  test('with no evidence anywhere, items say no strong match rather than guess', async () => {
    const site = await devSite()
    withoutGraph(site)
    site.jira.state.projects = site.jira.state.projects.map((project) => ({
      ...project,
      lead: null,
    }))
    for (const item of site.jira.state.workItems) item.commentAuthors = []
    const handover = await scannedFor(site)

    await expect(suggestAll(site, handover.id)).resolves.toContainEqual(
      expect.objectContaining({ state: 'done' }),
    )

    expect(everySuggestion(site, handover.id)).toEqual([])
  })
})

describe('suggesting in resumable slices', () => {
  const oneRun = async () => {
    const site = await devSite()
    const handover = await scannedFor(site)
    await suggestAll(site, handover.id)
    return everySuggestion(site, handover.id)
  }

  test('one slice with time to spare suggests for every item and reports progress by item', async () => {
    const site = await devSite()
    const handover = await scannedFor(site)
    const toSuggest = site.items.state.rows.filter(
      ({ itemType }) =>
        !['approval', 'request', 'blocked_project', 'blocked_space'].includes(itemType),
    ).length

    await expect(suggestSlice(site, handover.id)).resolves.toEqual({
      state: 'done',
      done: toSuggest,
      total: toSuggest,
    })
  })

  test('cut into many short slices, it resumes from its cursor and suggests the same', async () => {
    const site = await devSite()
    const handover = await scannedFor(site)
    site.clock.tickMs = sliceBudgetMs

    const steps = await suggestAll(site, handover.id)

    expect(steps.length).toBeGreaterThan(3)
    expect(steps.slice(0, -1).every(({ state }) => state === 'running')).toBe(true)
    expect(everySuggestion(site, handover.id)).toEqual(await oneRun())
  })

  test('a slice that crashes after saving some suggestions repeats them without duplicates', async () => {
    const site = await devSite()
    const handover = await scannedFor(site)
    const replace = site.suggestions.replace.bind(site.suggestions)
    let saves = 0
    vi.spyOn(site.suggestions, 'replace').mockImplementation(async (...args) => {
      await replace(...args)
      saves += 1
      if (saves === 2) throw new Error('Forge function timed out')
    })

    await expect(suggestSlice(site, handover.id)).rejects.toThrow('timed out')
    await suggestAll(site, handover.id)

    expect(everySuggestion(site, handover.id)).toEqual(await oneRun())
  })

  test('a 429 once items are being scored keeps the progress, and the next slice pauses on it', async () => {
    const site = await devSite()
    const handover = await scannedFor(site)
    site.jira.failNext('getProjectLead', 'rate-limited')
    site.jira.failNext('getProjectLead', 'rate-limited')

    const first = await suggestSlice(site, handover.id)
    const second = await suggestSlice(site, handover.id)

    expect(first).toMatchObject({ state: 'running' })
    expect(second).toEqual({
      state: 'paused',
      until: new Date(site.clock.now() + rateLimitSeconds * 1000).toISOString(),
    })
    await suggestAll(site, handover.id)
    expect(everySuggestion(site, handover.id)).toEqual(await oneRun())
  })

  test('a source that answers 404 or 403 for one item adds no evidence, and the rest goes on', async () => {
    const site = await devSite()
    const handover = await scannedFor(site)
    site.jira.failNext('listCommentAuthors', 'not-visible')

    await expect(suggestSlice(site, handover.id)).resolves.toMatchObject({ state: 'done' })

    expect(suggestionsFor(site, handover.id, 'work_item', payOne)).toEqual([
      { accountId: ana, score: 4, reasons: [sameTeam] },
      { accountId: sam, score: 3, reasons: [leadsPay] },
    ])
  })

  test('a second run of the same handover while one runs is told it is busy', async () => {
    const site = await devSite()
    const handover = await scannedFor(site)
    await site.steps.takeLease(suggestStepKey(handover.id), {
      owner: 'other',
      now: site.clock.now(),
      until: site.clock.now() + leaseMs,
    })

    await expect(suggestSlice(site, handover.id)).resolves.toEqual({ state: 'busy' })
  })

  test('asking again once finished answers done without reading anything', async () => {
    const site = await devSite()
    const handover = await scannedFor(site)
    await suggestAll(site, handover.id)
    const listCommentAuthors = vi.spyOn(site.jira, 'listCommentAuthors')

    await expect(suggestSlice(site, handover.id)).resolves.toMatchObject({ state: 'done' })
    expect(listCommentAuthors).not.toHaveBeenCalled()
  })

  test('a handover still being scanned is not suggested for yet', async () => {
    const site = await devSite()
    const { handover } = await site.handovers.start({
      leaverAccountId: me,
      leaverName: null,
      startedBy: me,
      source: 'admin_page',
      requestKey: null,
    })

    await expect(suggestSlice(site, handover.id)).rejects.toMatchObject({ code: 'INVALID_INPUT' })
  })

  test('an unknown handover is not visible', async () => {
    const site = await devSite()

    await expect(suggestSlice(site, '424242')).rejects.toMatchObject({ code: 'NOT_VISIBLE' })
  })
})

describe('the plan on the developer site, end to end', () => {
  test('after test account two comments on a sample work item and edits a sample page, a new scan suggests them for both', async () => {
    const site = await readySite()
    withoutGraph(site)
    await untilSettled(() => makeSlice(site))
    const handover = await scannedFor(site)
    await suggestAll(site, handover.id)
    const sampleItem = site.jira.state.workItems.find(({ labels }) =>
      labels.includes('handover-sample'),
    )
    const samplePage = site.confluence.state.pages.find(({ title }) =>
      title.startsWith('Sample: payments API runbook'),
    )
    if (!sampleItem || !samplePage) throw new Error('The sample is missing')
    site.jira.state.projects = site.jira.state.projects.map((project) => ({
      ...project,
      lead: null,
    }))
    sampleItem.commentAuthors.push(ana)
    samplePage.editors.push(ana)

    await expect(scanAgain(site, siteAdmin, { handoverId: handover.id })).resolves.toEqual({
      restarted: true,
    })
    await untilSettled(() => scanHandover(site, siteAdmin, { handoverId: handover.id }))
    withoutGraph(site)
    await suggestAll(site, handover.id)

    expect(suggestionsFor(site, handover.id, 'work_item', sampleItem.id)[0]).toEqual({
      accountId: ana,
      score: 3,
      reasons: [commented(1)],
    })
    expect(suggestionsFor(site, handover.id, 'page', samplePage.id)[0]).toEqual({
      accountId: ana,
      score: 3,
      reasons: [edited(1)],
    })
  })
})
