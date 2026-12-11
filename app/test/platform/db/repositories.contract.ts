import { describe, expect, test } from 'vitest'
import type { HandoversPort, NewHandover } from '../../../src/platform/db/handovers-port'
import type { ItemRow, ItemsPort } from '../../../src/platform/db/items-port'
import type { SampleRecordsPort } from '../../../src/platform/db/sample-records-port'
import type { SettingsPort } from '../../../src/platform/db/settings-port'
import type { StepKey, StepStatesPort } from '../../../src/platform/db/step-states-port'
import type { Reason, SuggestionsPort } from '../../../src/platform/db/suggestions-port'

export type Repositories = {
  settings: SettingsPort
  sampleRecords: SampleRecordsPort
  steps: StepStatesPort
  handovers: HandoversPort
  items: ItemsPort
  suggestions: SuggestionsPort
}

const me = '712020:admin'
const key: StepKey = { handoverId: '0', phase: 'sample', step: 'sample' }
const otherKey: StepKey = { handoverId: '0', phase: 'sample', step: 'other' }
const at = Date.parse('2026-12-11T09:00:00Z')
const lease = (owner: string, now = at) => ({ owner, now, until: now + 60_000 })
const begin = (seq: number, objectType: 'work_item' | 'page' = 'work_item') => ({
  createdBy: me,
  seq,
  objectType,
  parentRef: 'PAY',
})

const leaver = (accountId: string): NewHandover => ({
  leaverAccountId: accountId,
  leaverName: 'Priya Shah',
  startedBy: me,
  source: 'admin_page',
})

const workItem = (refId: string, title = `PAY-${refId} Item`): ItemRow => ({
  itemType: 'work_item',
  product: 'jira',
  mode: 'auto',
  refId,
  title,
  url: `/browse/PAY-${refId}`,
  context: { key: `PAY-${refId}` },
})

const page = (refId: string): ItemRow => ({
  itemType: 'page',
  product: 'confluence',
  mode: 'auto',
  refId,
  title: `Page ${refId}`,
  url: null,
  context: { spaceKey: 'IT' },
})

const commented = (count: number): Reason => ({
  kind: 'commented',
  source: 'jira',
  points: Math.min(9, 3 * count),
  count,
  place: null,
})

const suggested = (accountId: string, score: number) => ({
  accountId,
  score,
  reasons: [commented(score / 3)],
})

const savedItems = async ({ handovers, items }: Repositories, refIds: string[]) => {
  const { handover } = await handovers.start(leaver('712020:leaver'))
  await items.save(
    handover.id,
    'admin',
    refIds.map((refId) => workItem(refId)),
  )
  const listed = await items.list(handover.id, 'jira', null)
  return { handoverId: handover.id, itemIds: listed.map(({ id }) => id) }
}

export const repositoryContract = (make: () => Promise<Repositories>): void => {
  describe('handovers', () => {
    test('starting a handover opens it as scanning, numbered from one', async () => {
      const { handovers } = await make()

      const { handover, created } = await handovers.start(leaver('712020:leaver'))

      expect(created).toBe(true)
      expect(handover).toEqual({
        id: expect.stringMatching(/^\d+$/) as unknown,
        number: 1,
        leaverAccountId: '712020:leaver',
        leaverName: 'Priya Shah',
        preparedBy: me,
        status: 'scanning',
      })
      await expect(handovers.get(handover.id)).resolves.toEqual(handover)
    })

    test('a leaver with an open handover gets that one back, not a second', async () => {
      const { handovers } = await make()
      const first = await handovers.start(leaver('712020:leaver'))

      const again = await handovers.start({ ...leaver('712020:leaver'), startedBy: '712020:b' })

      expect(again).toEqual({ handover: first.handover, created: false })
      await expect(handovers.listRecent()).resolves.toHaveLength(1)
    })

    test('two starts for one leaver at the same moment open exactly one handover', async () => {
      const { handovers } = await make()

      const both = await Promise.all([
        handovers.start(leaver('712020:leaver')),
        handovers.start(leaver('712020:leaver')),
      ])

      expect(both.filter(({ created }) => created)).toHaveLength(1)
      expect(new Set(both.map(({ handover }) => handover.id)).size).toBe(1)
    })

    test('each new leaver gets the next number, even when started together', async () => {
      const { handovers } = await make()

      const started = await Promise.all(
        ['712020:a', '712020:b', '712020:c'].map((id) => handovers.start(leaver(id))),
      )

      expect(started.map(({ handover }) => handover.number).sort()).toEqual([1, 2, 3])
    })

    test('an unknown handover reads as missing', async () => {
      const { handovers } = await make()

      await expect(handovers.get('12345')).resolves.toBeUndefined()
    })

    test('a scanned handover moves on to preparing, and stays there', async () => {
      const { handovers } = await make()
      const { handover } = await handovers.start(leaver('712020:leaver'))

      await handovers.markScanned(handover.id)
      await handovers.markScanned(handover.id)

      await expect(handovers.get(handover.id)).resolves.toMatchObject({ status: 'preparing' })
    })

    test('a preparing handover is still the leaver’s open one', async () => {
      const { handovers } = await make()
      const first = await handovers.start(leaver('712020:leaver'))
      await handovers.markScanned(first.handover.id)

      const again = await handovers.start(leaver('712020:leaver'))

      expect(again).toEqual({
        handover: { ...first.handover, status: 'preparing' },
        created: false,
      })
    })

    test('scanning again moves a preparing handover back to scanning, and only that', async () => {
      const { handovers } = await make()
      const preparing = (await handovers.start(leaver('712020:a'))).handover
      const scanning = (await handovers.start(leaver('712020:b'))).handover
      await handovers.markScanned(preparing.id)

      await handovers.markScanning(preparing.id)
      await handovers.markScanning(scanning.id)

      await expect(handovers.get(preparing.id)).resolves.toMatchObject({ status: 'scanning' })
      await expect(handovers.get(scanning.id)).resolves.toMatchObject({ status: 'scanning' })
    })

    test('someone with an open handover is leaving, and anyone else is not', async () => {
      const { handovers } = await make()
      const { handover } = await handovers.start(leaver('712020:leaver'))
      await handovers.markScanned(handover.id)

      await expect(handovers.isLeaving('712020:leaver')).resolves.toBe(true)
      await expect(handovers.isLeaving('712020:staying')).resolves.toBe(false)
    })

    test('recent handovers come newest first with how many items each has', async () => {
      const { handovers, items } = await make()
      const older = (await handovers.start(leaver('712020:a'))).handover
      const newer = (await handovers.start(leaver('712020:b'))).handover
      await items.save(older.id, 'admin', [workItem('1'), workItem('2')])

      const recent = await handovers.listRecent()

      expect(recent.map(({ id, items: count }) => [id, count])).toEqual([
        [newer.id, 0],
        [older.id, 2],
      ])
    })
  })

  describe('items', () => {
    test('a saved item lists back as it was found', async () => {
      const { handovers, items } = await make()
      const { handover } = await handovers.start(leaver('712020:leaver'))

      await items.save(handover.id, 'admin', [workItem('1')])

      await expect(items.list(handover.id, 'jira', null)).resolves.toEqual([
        { ...workItem('1'), id: expect.stringMatching(/^\d+$/) as unknown },
      ])
    })

    test('saving nothing changes nothing', async () => {
      const { handovers, items } = await make()
      const { handover } = await handovers.start(leaver('712020:leaver'))

      await items.save(handover.id, 'admin', [])

      await expect(items.count(handover.id)).resolves.toEqual([])
    })

    test('finding the same object again updates it rather than adding a second row', async () => {
      const { handovers, items } = await make()
      const { handover } = await handovers.start(leaver('712020:leaver'))
      await items.save(handover.id, 'admin', [workItem('1')])

      await items.save(handover.id, 'admin', [workItem('1', 'PAY-1 Renamed'), workItem('2')])

      const listed = await items.list(handover.id, 'jira', null)
      expect(listed.map(({ refId, title }) => [refId, title]).sort()).toEqual([
        ['1', 'PAY-1 Renamed'],
        ['2', 'PAY-2 Item'],
      ])
    })

    test('items are counted by product, kind and how they move', async () => {
      const { handovers, items } = await make()
      const { handover } = await handovers.start(leaver('712020:leaver'))
      const other = (await handovers.start(leaver('712020:other'))).handover
      await items.save(handover.id, 'admin', [workItem('1'), workItem('2'), page('9')])
      await items.save(other.id, 'admin', [workItem('3')])

      await expect(items.count(handover.id)).resolves.toEqual([
        { product: 'confluence', itemType: 'page', mode: 'auto', count: 1 },
        { product: 'jira', itemType: 'work_item', mode: 'auto', count: 2 },
      ])
    })

    test('a product’s items come a page at a time, by kind, each page after the last', async () => {
      const { handovers, items } = await make()
      const { handover } = await handovers.start(leaver('712020:leaver'))
      const many = Array.from({ length: 105 }, (_, index) => workItem(String(index + 1)))
      await items.save(handover.id, 'admin', [
        ...many,
        { ...workItem('f'), itemType: 'filter', mode: 'auto' },
        page('9'),
      ])

      const first = await items.list(handover.id, 'jira', null)
      const last = first.at(-1)
      const second = last
        ? await items.list(handover.id, 'jira', { itemType: last.itemType, id: last.id })
        : []

      expect(first).toHaveLength(100)
      expect(first[0]?.itemType).toBe('filter')
      expect(second).toHaveLength(6)
      expect(new Set([...first, ...second].map(({ refId }) => refId)).size).toBe(106)
    })

    test('long titles and links are cut to fit rather than refused', async () => {
      const { handovers, items } = await make()
      const { handover } = await handovers.start(leaver('712020:leaver'))

      await items.save(handover.id, 'admin', [
        { ...workItem('1'), title: 't'.repeat(600), url: `/${'u'.repeat(1100)}` },
      ])

      const [saved] = await items.list(handover.id, 'jira', null)
      expect(saved?.title).toHaveLength(512)
      expect(saved?.url).toHaveLength(1024)
    })
  })

  describe('suggestions', () => {
    test('an item’s suggestions list back in rank order with their reasons', async () => {
      const repositories = await make()
      const { handoverId, itemIds } = await savedItems(repositories, ['1'])
      const [itemId = ''] = itemIds

      await repositories.suggestions.replace(handoverId, itemId, [
        suggested('712020:sam', 9),
        suggested('712020:ana', 6),
      ])

      await expect(repositories.suggestions.listFor(handoverId, [itemId])).resolves.toEqual({
        [itemId]: [suggested('712020:sam', 9), suggested('712020:ana', 6)],
      })
    })

    test('scoring an item again replaces its suggestions, and never touches another item', async () => {
      const repositories = await make()
      const { handoverId, itemIds } = await savedItems(repositories, ['1', '2'])
      const [first = '', second = ''] = itemIds
      await repositories.suggestions.replace(handoverId, first, [
        suggested('712020:sam', 9),
        suggested('712020:ana', 6),
      ])
      await repositories.suggestions.replace(handoverId, second, [suggested('712020:sam', 3)])

      await repositories.suggestions.replace(handoverId, first, [suggested('712020:tom', 3)])
      await repositories.suggestions.replace(handoverId, second, [])

      await expect(repositories.suggestions.listFor(handoverId, itemIds)).resolves.toEqual({
        [first]: [suggested('712020:tom', 3)],
      })
    })

    test('at most three suggestions are kept for an item', async () => {
      const repositories = await make()
      const { handoverId, itemIds } = await savedItems(repositories, ['1'])
      const [itemId = ''] = itemIds

      await repositories.suggestions.replace(
        handoverId,
        itemId,
        ['a', 'b', 'c', 'd'].map((who) => suggested(`712020:${who}`, 3)),
      )

      const listed = await repositories.suggestions.listFor(handoverId, [itemId])
      expect(listed[itemId]?.map(({ accountId }) => accountId)).toEqual([
        '712020:a',
        '712020:b',
        '712020:c',
      ])
    })

    test('listing for no items, or items without suggestions, lists nothing', async () => {
      const repositories = await make()
      const { handoverId, itemIds } = await savedItems(repositories, ['1'])

      await expect(repositories.suggestions.listFor(handoverId, [])).resolves.toEqual({})
      await expect(repositories.suggestions.listFor(handoverId, itemIds)).resolves.toEqual({})
    })

    test('leaders are the people with the most evidence across the handover, at most five', async () => {
      const repositories = await make()
      const { handoverId, itemIds } = await savedItems(repositories, ['1', '2', '3'])
      const [a = '', b = '', c = ''] = itemIds
      const { suggestions } = repositories
      await suggestions.replace(handoverId, a, [
        suggested('712020:sam', 9),
        suggested('712020:ana', 6),
      ])
      await suggestions.replace(handoverId, b, [
        suggested('712020:ana', 6),
        suggested('712020:bo', 3),
      ])
      await suggestions.replace(handoverId, c, [
        suggested('712020:cy', 3),
        suggested('712020:di', 3),
        { accountId: '712020:fallback', score: 0, reasons: [] },
      ])

      await expect(suggestions.leaders(handoverId)).resolves.toEqual([
        '712020:ana',
        '712020:sam',
        '712020:bo',
        '712020:cy',
        '712020:di',
      ])
    })

    test('another handover’s suggestions are never listed or counted', async () => {
      const repositories = await make()
      const { handoverId, itemIds } = await savedItems(repositories, ['1'])
      const [itemId = ''] = itemIds
      const other = (await repositories.handovers.start(leaver('712020:other'))).handover
      await repositories.suggestions.replace(handoverId, itemId, [suggested('712020:sam', 9)])

      await expect(repositories.suggestions.listFor(other.id, [itemId])).resolves.toEqual({})
      await expect(repositories.suggestions.leaders(other.id)).resolves.toEqual([])
    })
  })

  describe('settings', () => {
    test('a setting never written reads as missing', async () => {
      const { settings } = await make()

      await expect(settings.read('setting:page-space')).resolves.toBeUndefined()
    })

    test('a written setting reads back, and a second write replaces it', async () => {
      const { settings } = await make()

      await settings.write('setting:page-space', { id: '1', key: 'IT', name: 'IT' })
      await settings.write('setting:page-space', { id: '2', key: 'PAY', name: 'Payments' })

      await expect(settings.read('setting:page-space')).resolves.toEqual({
        id: '2',
        key: 'PAY',
        name: 'Payments',
      })
    })
  })

  describe('sample records', () => {
    test('a record begins as being created, with no product id yet', async () => {
      const { sampleRecords } = await make()

      await sampleRecords.begin(begin(2))

      await expect(sampleRecords.listActive()).resolves.toEqual([
        { ...begin(2), refId: null, status: 'creating' },
      ])
    })

    test('marking it created keeps its product id, and only once', async () => {
      const { sampleRecords } = await make()
      await sampleRecords.begin(begin(2))

      await sampleRecords.markCreated(2, '10101')
      await sampleRecords.markCreated(2, '99999')

      await expect(sampleRecords.listActive()).resolves.toEqual([
        { ...begin(2), refId: '10101', status: 'created' },
      ])
    })

    test('active records come in creation order', async () => {
      const { sampleRecords } = await make()
      for (const seq of [7, 1, 4]) await sampleRecords.begin(begin(seq))

      const seqs = (await sampleRecords.listActive()).map(({ seq }) => seq)

      expect(seqs).toEqual([1, 4, 7])
    })

    test('a closed record is no longer active, and closing again changes nothing', async () => {
      const { sampleRecords } = await make()
      await sampleRecords.begin(begin(2))
      await sampleRecords.begin(begin(10, 'page'))
      await sampleRecords.markCreated(2, '10101')

      await sampleRecords.close(2, 'removed', at)
      await sampleRecords.close(10, 'kept', at)
      await sampleRecords.close(2, 'not_visible', at)

      await expect(sampleRecords.listActive()).resolves.toEqual([])
    })

    test('after a removal the same object can be recorded again for a new sample', async () => {
      const { sampleRecords } = await make()
      await sampleRecords.begin(begin(2))
      await sampleRecords.markCreated(2, '10101')
      await sampleRecords.close(2, 'removed', at)

      await sampleRecords.begin(begin(2))
      await sampleRecords.markCreated(2, '10102')

      await expect(sampleRecords.listActive()).resolves.toEqual([
        { ...begin(2), refId: '10102', status: 'created' },
      ])
    })
    test('closed records are counted by how they closed, from a moment on', async () => {
      const { sampleRecords } = await make()
      for (const seq of [2, 3, 4, 10, 11]) await sampleRecords.begin(begin(seq))
      await sampleRecords.close(2, 'removed', at - 1)
      await sampleRecords.close(3, 'removed', at)
      await sampleRecords.close(4, 'not_visible', at + 5)
      await sampleRecords.close(10, 'kept', at + 5)
      await sampleRecords.close(11, 'kept', at + 6)

      await expect(sampleRecords.countClosedSince(at)).resolves.toEqual({
        removed: 1,
        not_visible: 1,
        kept: 2,
      })
      await expect(sampleRecords.countClosedSince(at + 10)).resolves.toEqual({})
    })

    test('records still active are never counted as closed', async () => {
      const { sampleRecords } = await make()
      await sampleRecords.begin(begin(2))

      await expect(sampleRecords.countClosedSince(0)).resolves.toEqual({})
    })
  })

  describe('step states', () => {
    test('a step never saved reads as missing, even while leased', async () => {
      const { steps } = await make()

      await expect(steps.read(key)).resolves.toBeUndefined()
      await steps.takeLease(key, lease('a'))
      await expect(steps.read(key)).resolves.toBeUndefined()
    })

    test('one lease at a time: a second owner is refused while it holds', async () => {
      const { steps } = await make()

      await expect(steps.takeLease(key, lease('a'))).resolves.toBe(true)
      await expect(steps.takeLease(key, lease('b'))).resolves.toBe(false)
      await expect(steps.takeLease(otherKey, lease('b'))).resolves.toBe(true)
    })

    test('a lease frees itself once its time has passed', async () => {
      const { steps } = await make()
      await steps.takeLease(key, lease('a'))

      await expect(steps.takeLease(key, lease('b', at + 61_000))).resolves.toBe(true)
    })

    test('a released lease can be taken at once', async () => {
      const { steps } = await make()
      await steps.takeLease(key, lease('a'))

      await steps.release(key, 'a')

      await expect(steps.takeLease(key, lease('b'))).resolves.toBe(true)
    })

    test('only the holder can release a lease', async () => {
      const { steps } = await make()
      await steps.takeLease(key, lease('a'))

      await steps.release(key, 'b')

      await expect(steps.takeLease(key, lease('b'))).resolves.toBe(false)
    })

    test('the holder saves the place, and it reads back after the lease is gone', async () => {
      const { steps } = await make()
      await steps.takeLease(key, lease('a'))

      await steps.save(key, 'a', { cursor: { job: 'make', n: 1 }, done: false, processed: 3 })
      await steps.release(key, 'a')

      await expect(steps.read(key)).resolves.toEqual({
        cursor: { job: 'make', n: 1 },
        done: false,
        processed: 3,
      })
    })

    test('a save without the lease is ignored', async () => {
      const { steps } = await make()
      await steps.takeLease(key, lease('a'))
      await steps.save(key, 'a', { cursor: { n: 1 }, done: false, processed: 1 })

      await steps.save(key, 'b', { cursor: { n: 2 }, done: true, processed: 2 })

      await expect(steps.read(key)).resolves.toEqual({
        cursor: { n: 1 },
        done: false,
        processed: 1,
      })
    })

    test('a finished step reads as done', async () => {
      const { steps } = await make()
      await steps.takeLease(key, lease('a'))

      await steps.save(key, 'a', { cursor: {}, done: true, processed: 12 })

      await expect(steps.read(key)).resolves.toEqual({ cursor: {}, done: true, processed: 12 })
    })
  })
}
