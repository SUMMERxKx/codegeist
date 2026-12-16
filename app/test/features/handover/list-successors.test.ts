import { describe, expect, test } from 'vitest'
import { getPlan } from '../../../src/features/handover/get-plan'
import { listSuccessors, readSuccessorsPage } from '../../../src/features/handover/list-successors'
import { successorPageSize } from '../../../src/platform/db/items'
import { devSite, siteAdmin } from '../../fakes/dev-site'

const personId = (index: number) => `712020:person-${String(index).padStart(3, '0')}`

const siteWithSuccessors = async (people: number) => {
  const site = await devSite()
  const { handover } = await site.handovers.start({
    leaverAccountId: '712020:leaver',
    leaverName: 'Priya Shah',
    startedBy: siteAdmin.accountId,
    source: 'admin_page',
    requestKey: null,
  })
  await site.items.save(
    handover.id,
    'admin',
    Array.from({ length: people }, (_, index) => ({
      itemType: 'filter',
      product: 'jira',
      mode: 'auto',
      refId: String(index),
      title: `Filter ${index}`,
      url: null,
      context: {},
    })),
  )
  for (const [index, { id }] of site.items.state.rows.entries()) {
    await site.items.choose(handover.id, id, personId(index))
  }
  site.jira.state.users.push({
    accountId: personId(successorPageSize),
    displayName: 'Robin Vale',
    email: 'robin@example.com',
    active: true,
    accountType: 'atlassian',
  })
  return { site, ref: { handoverId: handover.id } }
}

describe('reading who gets what past the first page', () => {
  test('the plan says how many people there are, and the next page names the rest', async () => {
    const { site, ref } = await siteWithSuccessors(successorPageSize + 1)

    const { review } = await getPlan(site, siteAdmin, ref)
    const after = review.successors.at(-1)
    if (!after) throw new Error('No successors')
    const rest = await listSuccessors(site, siteAdmin, { ...ref, after })

    expect(review.successors).toHaveLength(successorPageSize)
    expect(review.successorTotal).toBe(successorPageSize + 1)
    expect(rest).toEqual({
      successors: [{ accountId: personId(successorPageSize), count: 1 }],
      people: {
        [personId(successorPageSize)]: { name: 'Robin Vale', email: 'robin@example.com' },
      },
    })
  })

  test('a preparer reads only the handovers they prepare, and only people on items they found', async () => {
    const { site, ref } = await siteWithSuccessors(2)
    const after = { accountId: personId(0), count: 1 }
    const someone = { accountId: '712020:someone', role: 'preparer' } as const

    await expect(listSuccessors(site, someone, { ...ref, after })).rejects.toMatchObject({
      code: 'NOT_VISIBLE',
    })
    await expect(
      listSuccessors(site, { ...siteAdmin, role: 'preparer' }, { ...ref, after }),
    ).resolves.toEqual({ successors: [], people: {} })
  })

  test('a request that does not say where to start is refused', () => {
    const place = { handoverId: '9', afterCount: '2', afterAccountId: '712020:sam' }

    expect(readSuccessorsPage(place)).toEqual({
      handoverId: '9',
      after: { accountId: '712020:sam', count: 2 },
    })
    for (const wrong of [
      null,
      { ...place, afterCount: 2 },
      { ...place, afterCount: '-1' },
      { ...place, afterAccountId: 'not an id' },
      { ...place, handoverId: 'x' },
    ]) {
      expect(() => readSuccessorsPage(wrong)).toThrow()
    }
  })
})
