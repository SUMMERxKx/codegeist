import { describe, expect, test, vi } from 'vitest'
import { aiItems } from '../../../src/features/ai/ai-items'
import { aiUpdateItems } from '../../../src/features/ai/ai-update-items'
import { whatIInherited } from '../../../src/features/ai/inherited'
import { recordOutcome } from '../../../src/features/apply/record-outcome'
import { getPlan } from '../../../src/features/handover/get-plan'
import { listItems } from '../../../src/features/handover/list-items'
import type { Product } from '../../../src/platform/db/items-port'
import { devSite, siteAdmin, type DevSite } from '../../fakes/dev-site'
import { approver, itemOf, itemsOf, preparedSite, sam } from '../apply/apply-site'

const secret = 'SECRET new acquisition'
const confidential = /SECRET|Confidential|filter=777/
const caller = { accountId: sam, role: 'preparer' as const }

const filterRow = (title: string) => ({
  itemType: 'filter' as const,
  product: 'jira' as const,
  mode: 'auto' as const,
  refId: '777',
  title,
  url: '/issues/?filter=777',
  context: {},
})

const asSam = (site: DevSite) => {
  site.jira.state.myself = { accountId: sam, displayName: 'Sam Okafor' }
  site.jira.state.globalPermissions = []
}

// Sam found the filter while it was shared. Its owner then made it private and renamed it, and
// an admin's sweep saved the new name.
const planWithFilterMadePrivate = async () => {
  const site = await devSite()
  const { handover } = await site.handovers.start({
    leaverAccountId: siteAdmin.accountId,
    leaverName: 'Ines Garcia',
    startedBy: sam,
    source: 'admin_page',
    requestKey: null,
  })
  const filter = { id: '777', name: secret, owner: siteAdmin.accountId, projectId: null }
  site.jira.state.filters.push({ ...filter, private: true })
  asSam(site)
  await site.items.save(handover.id, 'preparer', [filterRow('Public at scan')])
  await site.items.save(handover.id, 'admin', [filterRow(secret)])
  const item = itemOf(site, 'filter')
  await site.items.note(handover.id, item.id, 'Confidential note')
  await site.suggestions.replace(handover.id, item.id, [
    {
      accountId: approver.accountId,
      score: 2,
      reasons: [
        { kind: 'commented', source: 'jira', points: 2, count: 1, place: 'Confidential source' },
      ],
    },
  ])
  const jiraPage = { handoverId: handover.id, product: 'jira' as const, after: null }
  const inherited = async () => {
    await site.handovers.move(handover.id, 'scanning', 'applying')
    await site.items.choose(handover.id, item.id, sam)
    await recordOutcome(
      site,
      { handoverId: handover.id, actor: approver.accountId },
      { id: item.id, successor: sam },
      { status: 'applied', reason: null, previousOwner: siteAdmin.accountId },
    )
  }
  return { site, handover, item, jiraPage, inherited }
}

describe('a stored item is shown only to someone who can see it in Jira or Confluence now', () => {
  test('a preparer reads nothing of a filter made private since their scan, on the screen or through AI', async () => {
    const { site, handover, jiraPage } = await planWithFilterMadePrivate()

    const screen = await listItems(site, caller, jiraPage)
    const ai = await aiItems(site, caller, {
      number: handover.number,
      product: 'jira',
      after: null,
    })

    expect(screen).toMatchObject({ items: [], hidden: 1, people: {} })
    expect(ai).toMatchObject({ items: [], hidden: 1 })
    expect(JSON.stringify([screen, ai])).not.toMatch(confidential)
  })

  test('the same row is shown again once the filter is shared again', async () => {
    const { site, jiraPage } = await planWithFilterMadePrivate()
    for (const filter of site.jira.state.filters) filter.private = false

    const answer = await listItems(site, caller, jiraPage)

    expect(answer.items.map(({ title }) => title)).toEqual([secret])
    expect(answer.hidden).toBe(0)
  })

  test('a row only an admin found stays a count for the preparer, even when Jira shows it to them', async () => {
    const { site, handover, jiraPage } = await planWithFilterMadePrivate()
    for (const filter of site.jira.state.filters) filter.private = false
    await site.items.forgetPreparerFinds(handover.id)

    await expect(listItems(site, caller, jiraPage)).resolves.toMatchObject({ items: [], hidden: 0 })
    await expect(getPlan(site, caller, jiraPage)).resolves.toMatchObject({ hidden: 1 })
  })

  test('an item inherited through a handover still being applied is counted, not named, once access is lost', async () => {
    const { site, inherited } = await planWithFilterMadePrivate()
    await inherited()

    const answer = await whatIInherited(site, { accountId: sam })

    expect(answer).toMatchObject({ items: [], hidden: 1, more: false })
    expect(JSON.stringify(answer)).not.toMatch(confidential)
  })

  test('AI cannot find a hidden item by its title or its id', async () => {
    const { site, handover, item } = await planWithFilterMadePrivate()
    const change = { successor: null, include: false, note: null, reason: 'Tidying up' }

    const answer = await aiUpdateItems(site, caller, {
      number: handover.number,
      items: [secret, item.id],
      ...change,
    })

    expect(answer).toMatchObject({ changed: false, unclear: [], missing: [secret, item.id] })
    expect(itemOf(site, 'filter').included).toBe(true)
  })

  test('the list of changes made through AI keeps the change, without the hidden item’s title or reason', async () => {
    const { site, handover, item } = await planWithFilterMadePrivate()
    await site.actionLog.from({ via: 'ai', reason: 'Confidential acquisition' }).add({
      handoverId: handover.id,
      itemId: item.id,
      actor: sam,
      action: 'note',
      result: 'ok',
      from: null,
      to: null,
      detail: null,
    })

    const plan = await getPlan(site, caller, { handoverId: handover.id })

    expect(plan.review.throughAi).toEqual({
      count: 1,
      latest: [{ action: 'note', title: null, hidden: true, to: null, by: sam, reason: null }],
    })
    expect(JSON.stringify(plan)).not.toMatch(confidential)
  })

  test.each([
    ['rate-limited', 'RATE_LIMITED'],
    ['unavailable', 'PRODUCT_UNAVAILABLE'],
  ] as const)(
    'when Jira is %s the answer is unavailable, never stored rows or a count',
    async (failure, code) => {
      const { site, jiraPage, inherited } = await planWithFilterMadePrivate()
      site.jira.failNext('readable', failure)
      await expect(listItems(site, caller, jiraPage)).rejects.toMatchObject({ code })

      await inherited()
      site.jira.failNext('readable', failure)
      await expect(whatIInherited(site, { accountId: sam })).rejects.toMatchObject({ code })
    },
  )

  test('someone Jira refuses altogether sees none of the rows', async () => {
    const { site, jiraPage } = await planWithFilterMadePrivate()
    site.jira.failNext('readable', 'not-allowed')

    await expect(listItems(site, caller, jiraPage)).resolves.toMatchObject({ items: [], hidden: 1 })
  })
})

describe('what an admin sees of a whole plan', () => {
  const shownTo = async (site: DevSite, handoverId: string, product: Product) =>
    listItems(site, approver, { handoverId, product, after: null })

  test('every kind of item is checked with one call a product page', async () => {
    const { site, ref } = await preparedSite()
    const jira = vi.spyOn(site.jira, 'readable')
    const confluence = vi.spyOn(site.confluence, 'readable')

    const pages = await Promise.all(
      (['jira', 'confluence', 'jsm'] as const).map((product) =>
        shownTo(site, ref.handoverId, product),
      ),
    )

    expect(pages.flatMap(({ items }) => items)).toHaveLength(itemsOf(site).length)
    expect(pages.every(({ hidden }) => hidden === 0)).toBe(true)
    expect(jira).toHaveBeenCalledTimes(2)
    expect(confluence).toHaveBeenCalledTimes(1)
  })

  test('a private filter is shown to a Jira admin, who Jira lets past its sharing', async () => {
    const { site, ref } = await preparedSite()
    site.jira.state.myself.accountId = approver.accountId
    for (const filter of site.jira.state.filters) filter.private = true

    const { items, hidden } = await shownTo(site, ref.handoverId, 'jira')

    expect(items.map(({ itemType }) => itemType)).toContain('filter')
    expect(hidden).toBe(0)
  })

  test('a page restricted from the admin is counted, not named', async () => {
    const { site, ref } = await preparedSite()
    const { title } = itemOf(site, 'page')
    for (const page of site.confluence.state.pages) page.hidden = true

    const answer = await shownTo(site, ref.handoverId, 'confluence')

    expect(answer.hidden).toBeGreaterThan(0)
    expect(JSON.stringify(answer)).not.toContain(title)
  })
})
