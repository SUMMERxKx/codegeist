import { describe, expect, test } from 'vitest'
import { listItems, readItemsPage } from '../../../src/features/handover/list-items'
import { itemPageSize } from '../../../src/platform/db/items'
import { devSite, siteAdmin } from '../../fakes/dev-site'

const filter = (refId: string) => ({
  itemType: 'filter' as const,
  product: 'jira' as const,
  mode: 'auto' as const,
  refId,
  title: `Filter ${refId}`,
  url: `/issues/?filter=${refId}`,
  context: {},
})

const startedSite = async () => {
  const site = await devSite()
  const { handover } = await site.handovers.start({
    leaverAccountId: '712020:leaver',
    leaverName: 'Priya Shah',
    startedBy: siteAdmin.accountId,
    source: 'admin_page',
    requestKey: null,
  })
  return { site, handoverId: handover.id }
}

describe('listing a product’s items', () => {
  test('a short list comes in one page with nothing after it', async () => {
    const { site, handoverId } = await startedSite()
    await site.items.save(handoverId, 'admin', [filter('1'), filter('2')])

    const page = await listItems(site, siteAdmin, { handoverId, product: 'jira', after: null })

    expect(page.items.map(({ refId }) => refId)).toEqual(['1', '2'])
    expect(page.next).toBeNull()
  })

  test('a full page says where the next one starts, and the next page follows on', async () => {
    const { site, handoverId } = await startedSite()
    await site.items.save(
      handoverId,
      'admin',
      Array.from({ length: itemPageSize + 3 }, (_, index) => filter(String(index))),
    )

    const first = await listItems(site, siteAdmin, { handoverId, product: 'jira', after: null })
    const second = await listItems(site, siteAdmin, {
      handoverId,
      product: 'jira',
      after: first.next,
    })

    expect(first.next).toEqual({ itemType: 'filter', id: first.items.at(-1)?.id })
    expect(second.items).toHaveLength(3)
    expect(second.next).toBeNull()
  })

  test('each item comes with its suggestions, best first, and whether it takes a successor', async () => {
    const { site, handoverId } = await startedSite()
    await site.items.save(handoverId, 'admin', [
      filter('1'),
      { ...filter('2'), itemType: 'blocked_project', mode: 'manual' },
    ])
    const [first] = site.items.state.rows
    const reasons = [
      { kind: 'same_team', source: 'teamwork_graph', points: 4, count: 0, place: null },
    ] as const
    await site.suggestions.replace(handoverId, first?.id ?? '', [
      { accountId: '712020:sam', score: 4, reasons: [...reasons] },
      { accountId: '712020:ana', score: 4, reasons: [...reasons] },
    ])

    const page = await listItems(site, siteAdmin, { handoverId, product: 'jira', after: null })

    expect(
      page.items.map(({ itemType, takesSuccessor, suggestions }) => ({
        itemType,
        takesSuccessor,
        people: suggestions.map(({ accountId }) => accountId),
      })),
    ).toEqual([
      { itemType: 'blocked_project', takesSuccessor: false, people: [] },
      { itemType: 'filter', takesSuccessor: true, people: ['712020:sam', '712020:ana'] },
    ])
  })

  test('the request names a handover and a product, and where to continue only as a pair', () => {
    expect(readItemsPage({ handoverId: '5', product: 'jsm' })).toEqual({
      handoverId: '5',
      product: 'jsm',
      after: null,
    })
    expect(
      readItemsPage({ handoverId: '5', product: 'jira', afterType: 'filter', afterId: '12' }),
    ).toEqual({ handoverId: '5', product: 'jira', after: { itemType: 'filter', id: '12' } })
    for (const payload of [
      { handoverId: '5', product: 'trello' },
      { handoverId: '5', product: 'jira', afterType: 'filter' },
      { handoverId: '5', product: 'jira', afterId: '12' },
      { handoverId: '5', product: 'jira', afterType: 'board', afterId: '12' },
      { handoverId: '5', product: 'jira', afterType: 'filter', afterId: '1 OR 1' },
      { handoverId: '5', product: 'jira', afterType: 'toString', afterId: '1' },
      null,
    ]) {
      expect(() => readItemsPage(payload)).toThrow(
        expect.objectContaining({ code: 'INVALID_INPUT' }),
      )
    }
  })
})
