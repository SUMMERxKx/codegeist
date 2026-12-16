import { randomUUID } from 'node:crypto'
import { describe, expect, test } from 'vitest'
import { samplePlan } from '../../../src/features/review/sample-plan'
import type {
  ActionLogPort,
  LogSource,
  NewLogEntry,
} from '../../../src/platform/db/action-log-port'
import type { HandoversPort, NewHandover } from '../../../src/platform/db/handovers-port'
import { successorPageSize } from '../../../src/platform/db/items'
import type {
  ItemRow,
  ItemsPort,
  PendingLog,
  SuccessorCount,
} from '../../../src/platform/db/items-port'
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
  actionLog: ActionLogPort
  actionLogFrom: (source: LogSource) => ActionLogPort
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
  marker: `marker-${String(seq)}`,
})

const leaver = (accountId: string): NewHandover => ({
  leaverAccountId: accountId,
  leaverName: 'Priya Shah',
  startedBy: me,
  source: 'admin_page',
  requestKey: null,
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

const unplanned = {
  included: true,
  successor: null,
  chosenBy: null,
  note: null,
  status: 'planned',
  reason: null,
}

const logged = (handoverId: string, entry: Partial<NewLogEntry>): NewLogEntry => ({
  handoverId,
  itemId: null,
  actor: me,
  action: 'submit',
  result: 'ok',
  from: null,
  to: null,
  detail: null,
  ...entry,
})

const owed = (handoverId: string, itemId: string, key: string = randomUUID()): PendingLog => ({
  key,
  entry: { ...logged(handoverId, { action: 'move', result: 'applied' }), itemId },
})

// created_at counts milliseconds, so rows written within one share it and their order is open.
const aMomentLater = () => new Promise((resolve) => setTimeout(resolve, 5))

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
  const listed = await items.list(handover.id, 'jira', null, 'admin')
  return { handoverId: handover.id, itemIds: listed.map(({ id }) => id) }
}

export const repositoryContract = (make: () => Promise<Repositories>): void => {
  describe('handovers', () => {
    test('newer finished handovers never hide an older open one, and more open ones than fit is said', async () => {
      const { handovers } = await make()
      const old = (await handovers.start(leaver('old-open'))).handover
      for (let i = 0; i < 50; i++) {
        const next = (await handovers.start(leaver(`closed-${i}`))).handover
        await handovers.close(next.id, 'scanning', i % 2 === 0 ? 'done' : 'cancelled')
      }
      await expect(handovers.listOpen(null)).resolves.toMatchObject({
        handovers: [{ id: old.id }],
        more: false,
      })
      await expect(handovers.listOpen('other-preparer')).resolves.toEqual({
        handovers: [],
        more: false,
      })
      for (let i = 0; i < 50; i++) await handovers.start(leaver(`open-${i}`))
      const listed = await handovers.listOpen(me)
      expect(listed.handovers).toHaveLength(50)
      expect(listed.more).toBe(true)
    })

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
        defaultSuccessor: null,
        requestKey: null,
      })
      await expect(handovers.get(handover.id)).resolves.toEqual(handover)
    })

    test('a leaver with an open handover gets that one back, not a second', async () => {
      const { handovers } = await make()
      const first = await handovers.start(leaver('712020:leaver'))

      const again = await handovers.start({ ...leaver('712020:leaver'), startedBy: '712020:b' })

      expect(again).toEqual({ handover: first.handover, created: false })
      await expect(handovers.listRecent(null)).resolves.toHaveLength(1)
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

    test('a handover moves on only from the status named, and says whether it moved', async () => {
      const { handovers } = await make()
      const { handover } = await handovers.start(leaver('712020:leaver'))

      await expect(handovers.move(handover.id, 'scanning', 'preparing')).resolves.toBe(true)
      await expect(handovers.move(handover.id, 'scanning', 'preparing')).resolves.toBe(false)
      await expect(handovers.move(handover.id, 'waiting', 'applying')).resolves.toBe(false)

      await expect(handovers.get(handover.id)).resolves.toMatchObject({ status: 'preparing' })
    })

    test('a handover walks from preparing through waiting and applying to done', async () => {
      const { handovers } = await make()
      const { handover } = await handovers.start(leaver('712020:leaver'))
      const steps = [
        ['scanning', 'preparing'],
        ['preparing', 'waiting'],
        ['waiting', 'applying'],
        ['applying', 'done'],
      ] as const

      for (const [from, to] of steps) {
        await expect(handovers.move(handover.id, from, to)).resolves.toBe(true)
      }

      await expect(handovers.get(handover.id)).resolves.toMatchObject({ status: 'done' })
    })

    test('finishing closes a handover: its leaver is free, and a new start opens a second', async () => {
      const { handovers } = await make()
      const { handover } = await handovers.start(leaver('712020:leaver'))
      await handovers.move(handover.id, 'scanning', 'applying')

      await expect(handovers.close(handover.id, 'applying', 'done')).resolves.toBe(true)

      await expect(handovers.get(handover.id)).resolves.toMatchObject({ status: 'done' })
      await expect(handovers.isLeaving('712020:leaver')).resolves.toBe(false)
      const next = await handovers.start(leaver('712020:leaver'))
      expect(next).toMatchObject({ created: true, handover: { number: 2, status: 'scanning' } })
      await expect(handovers.isLeaving('712020:leaver')).resolves.toBe(true)
    })

    test('a handover is cancelled only from the status named, and that frees its leaver', async () => {
      const { handovers } = await make()
      const { handover } = await handovers.start(leaver('712020:leaver'))

      await expect(handovers.close(handover.id, 'preparing', 'cancelled')).resolves.toBe(false)
      await expect(handovers.isLeaving('712020:leaver')).resolves.toBe(true)
      await expect(handovers.close(handover.id, 'scanning', 'cancelled')).resolves.toBe(true)

      await expect(handovers.get(handover.id)).resolves.toMatchObject({ status: 'cancelled' })
      await expect(handovers.isLeaving('712020:leaver')).resolves.toBe(false)
    })

    test('closed handovers of one leaver never collide, however many there are', async () => {
      const { handovers } = await make()
      for (let round = 0; round < 3; round += 1) {
        const { handover, created } = await handovers.start(leaver('712020:leaver'))
        expect(created).toBe(true)
        await expect(handovers.close(handover.id, 'scanning', 'cancelled')).resolves.toBe(true)
      }

      await expect(handovers.start(leaver('712020:leaver'))).resolves.toMatchObject({
        created: true,
        handover: { number: 4 },
      })
    })

    test('a handover finished without being closed, as version 4.3.0 did, lets its leaver go', async () => {
      const { handovers } = await make()
      const { handover } = await handovers.start(leaver('712020:leaver'))
      await handovers.move(handover.id, 'scanning', 'done')

      await expect(handovers.isLeaving('712020:leaver')).resolves.toBe(false)
      await expect(handovers.start(leaver('712020:leaver'))).resolves.toMatchObject({
        created: true,
        handover: { number: 2 },
      })
    })

    test('a handover started from a request is found by its key, the newest first', async () => {
      const { handovers } = await make()
      await expect(handovers.latestForRequest('ITH-5')).resolves.toBeUndefined()
      const first = await handovers.start({ ...leaver('712020:a'), requestKey: 'ITH-5' })
      await handovers.close(first.handover.id, 'scanning', 'cancelled')
      await handovers.start({ ...leaver('712020:b'), requestKey: 'ITH-6' })
      const second = await handovers.start({ ...leaver('712020:a'), requestKey: 'ITH-5' })

      expect(second.handover.requestKey).toBe('ITH-5')
      await expect(handovers.latestForRequest('ITH-5')).resolves.toEqual(second.handover)
      await expect(handovers.latestForRequest('ITH-6')).resolves.toMatchObject({
        leaverAccountId: '712020:b',
      })
    })

    test('a leaver’s latest handover is their newest one, closed or open', async () => {
      const { handovers } = await make()
      await expect(handovers.latestForLeaver('712020:a')).resolves.toBeUndefined()
      const first = await handovers.start(leaver('712020:a'))
      await handovers.close(first.handover.id, 'scanning', 'cancelled')
      await handovers.start(leaver('712020:b'))
      await expect(handovers.latestForLeaver('712020:a')).resolves.toMatchObject({
        id: first.handover.id,
        status: 'cancelled',
      })
      const second = await handovers.start(leaver('712020:a'))

      await expect(handovers.latestForLeaver('712020:a')).resolves.toEqual(second.handover)
    })

    test('a handover is found by its number, and a number nobody has finds none', async () => {
      const { handovers } = await make()
      const first = await handovers.start(leaver('712020:a'))
      const second = await handovers.start(leaver('712020:b'))

      await expect(handovers.byNumber(second.handover.number)).resolves.toEqual(second.handover)
      await expect(handovers.byNumber(first.handover.number)).resolves.toMatchObject({
        id: first.handover.id,
        leaverAccountId: '712020:a',
      })
      await expect(handovers.byNumber(second.handover.number + 1)).resolves.toBeUndefined()
    })

    test('a request is linked only to a handover not linked to one yet', async () => {
      const { handovers } = await make()
      const { handover } = await handovers.start(leaver('712020:leaver'))

      await expect(handovers.linkRequest(handover.id, 'ITH-5')).resolves.toBe(true)
      await expect(handovers.linkRequest(handover.id, 'ITH-6')).resolves.toBe(false)

      await expect(handovers.get(handover.id)).resolves.toMatchObject({ requestKey: 'ITH-5' })
      await expect(handovers.latestForRequest('ITH-6')).resolves.toBeUndefined()
    })

    test('a handover keeps its default successor, and starts without one', async () => {
      const { handovers } = await make()
      const { handover } = await handovers.start(leaver('712020:leaver'))
      expect(handover.defaultSuccessor).toBeNull()

      await handovers.setDefaultSuccessor(handover.id, '712020:sam')

      await expect(handovers.get(handover.id)).resolves.toMatchObject({
        defaultSuccessor: '712020:sam',
      })
    })

    test('a preparing handover is still the leaver’s open one', async () => {
      const { handovers } = await make()
      const first = await handovers.start(leaver('712020:leaver'))
      await handovers.move(first.handover.id, 'scanning', 'preparing')

      const again = await handovers.start(leaver('712020:leaver'))

      expect(again).toEqual({
        handover: { ...first.handover, status: 'preparing' },
        created: false,
      })
    })

    test('a move changes only the handover named', async () => {
      const { handovers } = await make()
      const moved = (await handovers.start(leaver('712020:a'))).handover
      const kept = (await handovers.start(leaver('712020:b'))).handover

      await handovers.move(moved.id, 'scanning', 'preparing')

      await expect(handovers.get(moved.id)).resolves.toMatchObject({ status: 'preparing' })
      await expect(handovers.get(kept.id)).resolves.toMatchObject({ status: 'scanning' })
    })

    test('someone with an open handover is leaving, and anyone else is not', async () => {
      const { handovers } = await make()
      const { handover } = await handovers.start(leaver('712020:leaver'))
      await handovers.move(handover.id, 'scanning', 'preparing')

      await expect(handovers.isLeaving('712020:leaver')).resolves.toBe(true)
      await expect(handovers.isLeaving('712020:staying')).resolves.toBe(false)
    })

    test('a handover has no page until one is saved, and a later save replaces it', async () => {
      const { handovers } = await make()
      const { handover } = await handovers.start(leaver('712020:leaver'))
      const other = (await handovers.start(leaver('712020:other'))).handover
      const page = { pageId: '300001', url: null, spaceId: '98305' }
      const moved = {
        pageId: '300001',
        url: 'https://example.atlassian.net/wiki/spaces/PAY/pages/300001',
        spaceId: '98306',
      }

      await expect(handovers.pageOf(handover.id)).resolves.toBeUndefined()
      await handovers.savePage(handover.id, page)
      await expect(handovers.pageOf(handover.id)).resolves.toEqual(page)
      await handovers.savePage(handover.id, moved)

      await expect(handovers.pageOf(handover.id)).resolves.toEqual(moved)
      await expect(handovers.pageOf(other.id)).resolves.toBeUndefined()
      await expect(handovers.get(handover.id)).resolves.toEqual(handover)
    })

    test('recent handovers come newest first with how many items each has', async () => {
      const { handovers, items } = await make()
      const older = (await handovers.start(leaver('712020:a'))).handover
      const newer = (await handovers.start(leaver('712020:b'))).handover
      await items.save(older.id, 'admin', [workItem('1'), workItem('2')])

      const recent = await handovers.listRecent(null)

      expect(recent.map(({ id, items: count }) => [id, count])).toEqual([
        [newer.id, 0],
        [older.id, 2],
      ])
    })
  })

  describe('what a preparer may see', () => {
    const foundByBoth = async ({ handovers, items }: Repositories) => {
      const { handover } = await handovers.start(leaver('712020:leaver'))
      await items.save(handover.id, 'preparer', [workItem('1'), workItem('2')])
      await items.save(handover.id, 'admin', [workItem('3'), page('9')])
      const listed = await items.list(handover.id, 'jira', null, 'admin')
      const idOf = (refId: string) => listed.find((item) => item.refId === refId)?.id ?? ''
      return { handoverId: handover.id, idOf }
    }

    test('a preparer lists, counts and reads only what a preparer found; an admin, everything', async () => {
      const repositories = await make()
      const { items } = repositories
      const { handoverId, idOf } = await foundByBoth(repositories)

      const refIds = async (seenBy: 'admin' | 'preparer') =>
        (await items.list(handoverId, 'jira', null, seenBy)).map(({ refId }) => refId).sort()
      await expect(refIds('preparer')).resolves.toEqual(['1', '2'])
      await expect(refIds('admin')).resolves.toEqual(['1', '2', '3'])
      await expect(items.count(handoverId, 'preparer')).resolves.toEqual([
        { product: 'jira', itemType: 'work_item', mode: 'auto', count: 2 },
      ])
      await expect(items.get(handoverId, idOf('3'), 'preparer')).resolves.toBeUndefined()
      await expect(items.get(handoverId, idOf('3'), 'admin')).resolves.toMatchObject({
        refId: '3',
      })
    })

    test('a preparer’s tally, successors and choose-for-all leave out what only an admin found', async () => {
      const repositories = await make()
      const { items } = repositories
      const { handoverId, idOf } = await foundByBoth(repositories)

      await expect(
        items.chooseForAll(handoverId, '712020:sam', ['work_item'], true, 'preparer'),
      ).resolves.toBe(2)

      await expect(items.get(handoverId, idOf('3'), 'admin')).resolves.toMatchObject({
        successor: null,
      })
      await expect(items.successors(handoverId, 'preparer', null)).resolves.toEqual([
        { accountId: '712020:sam', count: 2 },
      ])
      const counted = async (seenBy: 'admin' | 'preparer') =>
        (await items.tally(handoverId, seenBy)).reduce((total, { count }) => total + count, 0)
      await expect(counted('preparer')).resolves.toBe(2)
      await expect(counted('admin')).resolves.toBe(4)
    })

    test('an item an admin found becomes the preparer’s once the preparer finds it too, never the reverse', async () => {
      const repositories = await make()
      const { items } = repositories
      const { handoverId } = await foundByBoth(repositories)

      await items.save(handoverId, 'preparer', [workItem('3')])
      await items.save(handoverId, 'admin', [workItem('1')])

      const refIds = (await items.list(handoverId, 'jira', null, 'preparer')).map(
        ({ refId }) => refId,
      )
      expect(refIds.sort()).toEqual(['1', '2', '3'])
    })

    test('a new preparer takes the handover only from the status it was read in', async () => {
      const { handovers } = await make()
      const { handover } = await handovers.start(leaver('712020:leaver'))

      await expect(handovers.setPreparer(handover.id, 'preparing', '712020:sam')).resolves.toBe(
        false,
      )
      await expect(handovers.setPreparer(handover.id, 'scanning', '712020:sam')).resolves.toBe(true)
      await expect(handovers.get(handover.id)).resolves.toMatchObject({ preparedBy: '712020:sam' })
    })

    test('forgetting the preparer’s finds makes them admin found, for that handover only', async () => {
      const repositories = await make()
      const { handovers, items } = repositories
      const { handoverId } = await foundByBoth(repositories)
      const other = (await handovers.start(leaver('712020:other'))).handover
      await items.save(other.id, 'preparer', [workItem('1')])

      await expect(items.forgetPreparerFinds(handoverId)).resolves.toBe(2)

      await expect(items.list(handoverId, 'jira', null, 'preparer')).resolves.toEqual([])
      await expect(items.list(other.id, 'jira', null, 'preparer')).resolves.toHaveLength(1)
    })

    test('a preparer’s list of handovers holds only the ones they prepare', async () => {
      const { handovers } = await make()
      await handovers.start(leaver('712020:a'))
      const theirs = (await handovers.start({ ...leaver('712020:b'), startedBy: '712020:sam' }))
        .handover

      await expect(handovers.listRecent('712020:sam')).resolves.toEqual([{ ...theirs, items: 0 }])
      await expect(handovers.listRecent(null)).resolves.toHaveLength(2)
    })
  })

  describe('items', () => {
    test('sample selection reads all pages and products by recorded id while respecting the reader role', async () => {
      const repositories = await make()
      const { handover } = await repositories.handovers.start(leaver('712020:leaver'))
      await repositories.items.save(handover.id, 'admin', [
        ...Array.from({ length: 105 }, (_, i) => workItem(String(i + 1), 'Sample look-alike')),
        page('105'),
      ])
      await repositories.items.save(handover.id, 'preparer', [workItem('106', 'Renamed sample')])
      await repositories.sampleRecords.begin(begin(2))
      await repositories.sampleRecords.markCreated(2, '105')
      await repositories.sampleRecords.begin(begin(3))
      await repositories.sampleRecords.markCreated(3, '106')
      const admin = await samplePlan(repositories, handover.id, 'admin')
      expect(admin.items).toHaveLength(107)
      expect(
        admin.items
          .filter(({ id }) => admin.sampleIds.has(id))
          .map(({ refId }) => refId)
          .sort(),
      ).toEqual(['105', '106'])
      const preparer = await samplePlan(repositories, handover.id, 'preparer')
      expect(preparer.items).toHaveLength(1)
      expect(preparer.sampleIds.size).toBe(1)
    })

    test('a saved item lists back as it was found', async () => {
      const { handovers, items } = await make()
      const { handover } = await handovers.start(leaver('712020:leaver'))

      await items.save(handover.id, 'admin', [workItem('1')])

      await expect(items.list(handover.id, 'jira', null, 'admin')).resolves.toEqual([
        { ...workItem('1'), ...unplanned, id: expect.stringMatching(/^\d+$/) as unknown },
      ])
    })

    test('saving nothing changes nothing', async () => {
      const { handovers, items } = await make()
      const { handover } = await handovers.start(leaver('712020:leaver'))

      await items.save(handover.id, 'admin', [])

      await expect(items.count(handover.id, 'admin')).resolves.toEqual([])
    })

    test('finding the same object again updates it rather than adding a second row', async () => {
      const { handovers, items } = await make()
      const { handover } = await handovers.start(leaver('712020:leaver'))
      await items.save(handover.id, 'admin', [workItem('1')])

      await items.save(handover.id, 'admin', [workItem('1', 'PAY-1 Renamed'), workItem('2')])

      const listed = await items.list(handover.id, 'jira', null, 'admin')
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

      await expect(items.count(handover.id, 'admin')).resolves.toEqual([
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

      const first = await items.list(handover.id, 'jira', null, 'admin')
      const last = first.at(-1)
      const second = last
        ? await items.list(handover.id, 'jira', { itemType: last.itemType, id: last.id }, 'admin')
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

      const [saved] = await items.list(handover.id, 'jira', null, 'admin')
      expect(saved?.title).toHaveLength(512)
      expect(saved?.url).toHaveLength(1024)
    })
  })

  describe('item plans and outcomes', () => {
    const plannedItems = async (repositories: Repositories, refIds: string[]) => {
      const saved = await savedItems(repositories, refIds)
      return {
        ...saved,
        get: (itemId: string) => repositories.items.get(saved.handoverId, itemId, 'admin'),
      }
    }

    test('an item reads back by id, and an item of another handover does not', async () => {
      const repositories = await make()
      const { handoverId, itemIds, get } = await plannedItems(repositories, ['1'])
      const other = (await repositories.handovers.start(leaver('712020:other'))).handover
      const [itemId = ''] = itemIds

      await expect(get(itemId)).resolves.toMatchObject({ refId: '1', ...unplanned })
      await expect(repositories.items.get(other.id, itemId, 'admin')).resolves.toBeUndefined()
      await expect(repositories.items.get(handoverId, '999999', 'admin')).resolves.toBeUndefined()
    })

    test('a suggestion becomes the choice until a person chooses, and never after', async () => {
      const repositories = await make()
      const { handoverId, itemIds, get } = await plannedItems(repositories, ['1'])
      const [itemId = ''] = itemIds

      await repositories.items.suggest(handoverId, itemId, '712020:sam')
      await expect(get(itemId)).resolves.toMatchObject({
        successor: '712020:sam',
        chosenBy: 'suggestion',
      })
      await repositories.items.choose(handoverId, itemId, '712020:ana')
      await repositories.items.suggest(handoverId, itemId, '712020:bo')

      await expect(get(itemId)).resolves.toMatchObject({
        successor: '712020:ana',
        chosenBy: 'person',
      })
    })

    test('a suggestion of nobody clears a suggested choice', async () => {
      const repositories = await make()
      const { handoverId, itemIds, get } = await plannedItems(repositories, ['1'])
      const [itemId = ''] = itemIds
      await repositories.items.suggest(handoverId, itemId, '712020:sam')

      await repositories.items.suggest(handoverId, itemId, null)

      await expect(get(itemId)).resolves.toMatchObject({ successor: null, chosenBy: null })
    })

    test('a default fills only rows without a choice, or every row still to move', async () => {
      const repositories = await make()
      const { handoverId, itemIds, get } = await plannedItems(repositories, ['1', '2', '3'])
      const [first = '', second = '', third = ''] = itemIds
      await repositories.items.choose(handoverId, first, '712020:ana')
      await repositories.items.record(
        handoverId,
        third,
        {
          status: 'applied',
          reason: null,
          previousOwner: '712020:leaver',
        },
        owed(handoverId, third),
      )

      await expect(
        repositories.items.chooseForAll(handoverId, '712020:sam', ['work_item'], true, 'admin'),
      ).resolves.toBe(1)
      await expect(get(first)).resolves.toMatchObject({ successor: '712020:ana' })
      await expect(get(second)).resolves.toMatchObject({
        successor: '712020:sam',
        chosenBy: 'default',
      })

      await expect(
        repositories.items.chooseForAll(handoverId, '712020:bo', ['work_item'], false, 'admin'),
      ).resolves.toBe(2)
      await expect(get(first)).resolves.toMatchObject({ successor: '712020:bo' })
      await expect(get(third)).resolves.toMatchObject({ successor: null, status: 'applied' })
      await expect(
        repositories.items.chooseForAll(handoverId, '712020:bo', ['page'], false, 'admin'),
      ).resolves.toBe(0)
      await expect(
        repositories.items.chooseForAll(handoverId, '712020:bo', [], false, 'admin'),
      ).resolves.toBe(0)
    })

    test('an item can be left out and its note kept, cut to fit', async () => {
      const repositories = await make()
      const { handoverId, itemIds, get } = await plannedItems(repositories, ['1'])
      const [itemId = ''] = itemIds

      await repositories.items.include(handoverId, itemId, false)
      await repositories.items.note(handoverId, itemId, 'n'.repeat(1200))
      await expect(get(itemId)).resolves.toMatchObject({ included: false })
      expect((await get(itemId))?.note).toHaveLength(1000)

      await repositories.items.note(handoverId, itemId, null)
      await repositories.items.include(handoverId, itemId, true)
      await expect(get(itemId)).resolves.toMatchObject({ included: true, note: null })
    })

    test('many items are left out and taken back in one write, for their handover only', async () => {
      const repositories = await make()
      const { handoverId, itemIds, get } = await plannedItems(repositories, ['1', '2', '3'])
      const [first = '', second = '', third = ''] = itemIds

      await repositories.items.includeMany(handoverId, [first, second], false)
      await repositories.items.includeMany(handoverId, [], false)
      await repositories.items.includeMany('999', [third], false)
      await expect(get(first)).resolves.toMatchObject({ included: false })
      await expect(get(second)).resolves.toMatchObject({ included: false })
      await expect(get(third)).resolves.toMatchObject({ included: true })

      await repositories.items.includeMany(handoverId, [first], true)
      await expect(get(first)).resolves.toMatchObject({ included: true })
    })

    test('a flag sets status and reason, a new choice clears a refusal, and moved items stay moved', async () => {
      const repositories = await make()
      const { handoverId, itemIds, get } = await plannedItems(repositories, ['1', '2'])
      const [first = '', second = ''] = itemIds
      await repositories.items.flag(handoverId, first, 'planned', 'inactive')
      await repositories.items.flag(handoverId, second, 'not_visible', 'NOT_VISIBLE')

      await repositories.items.choose(handoverId, first, '712020:sam')
      await repositories.items.choose(handoverId, second, '712020:sam')
      await expect(get(first)).resolves.toMatchObject({ status: 'planned', reason: null })
      await expect(get(second)).resolves.toMatchObject({
        status: 'not_visible',
        reason: 'NOT_VISIBLE',
      })

      await repositories.items.record(
        handoverId,
        first,
        {
          status: 'applied',
          reason: null,
          previousOwner: '712020:leaver',
        },
        owed(handoverId, first),
      )
      await repositories.items.flag(handoverId, first, 'changed', null)
      await expect(get(first)).resolves.toMatchObject({ status: 'applied' })
    })

    test('pending lists chosen, included, automatic items still planned, by id, up to the limit', async () => {
      const repositories = await make()
      const { handoverId, itemIds } = await plannedItems(repositories, ['1', '2', '3', '4', '5'])
      const [a = '', b = '', c = '', d = ''] = itemIds
      for (const itemId of [a, b, c, d]) {
        await repositories.items.choose(handoverId, itemId, '712020:sam')
      }
      await repositories.items.include(handoverId, b, false)
      await repositories.items.flag(handoverId, c, 'changed', null)

      const pending = await repositories.items.pending(handoverId, 'work_item', 1)
      const all = await repositories.items.pending(handoverId, 'work_item', 50)

      expect(pending.map(({ id }) => id)).toEqual([a])
      expect(all.map(({ id }) => id)).toEqual([a, d])
      expect(all[0]).toMatchObject({ successor: '712020:sam' })
      await expect(repositories.items.pending(handoverId, 'page', 50)).resolves.toEqual([])
    })

    test('an outcome is recorded with the previous owner, and failed items go back to planned on retry', async () => {
      const repositories = await make()
      const { handoverId, itemIds, get } = await plannedItems(repositories, ['1', '2'])
      const [first = '', second = ''] = itemIds
      await repositories.items.record(
        handoverId,
        first,
        {
          status: 'failed',
          reason: 'REFUSED',
          previousOwner: '712020:leaver',
        },
        owed(handoverId, first),
      )
      await repositories.items.record(
        handoverId,
        second,
        {
          status: 'applied',
          reason: null,
          previousOwner: '712020:leaver',
        },
        owed(handoverId, second),
      )

      await expect(get(first)).resolves.toMatchObject({ status: 'failed', reason: 'REFUSED' })
      await expect(repositories.items.retryFailed(handoverId)).resolves.toBe(1)
      await expect(get(first)).resolves.toMatchObject({ status: 'planned', reason: null })
      await expect(get(second)).resolves.toMatchObject({ status: 'applied' })
      await expect(repositories.items.retryFailed(handoverId)).resolves.toBe(0)
    })

    test('an outcome and the log entry it owes are stored together, once, until it is acknowledged', async () => {
      const repositories = await make()
      const { items } = repositories
      const { handoverId, itemIds, get } = await plannedItems(repositories, ['1', '2'])
      const [first = '', second = ''] = itemIds
      const outcome = {
        status: 'applied' as const,
        reason: null,
        previousOwner: '712020:leaver',
      }
      const log = owed(handoverId, first)

      await expect(items.record(handoverId, first, outcome, log)).resolves.toBe(true)
      await expect(
        items.record(handoverId, first, { ...outcome, status: 'failed' }, owed(handoverId, first)),
      ).resolves.toBe(false)

      await expect(get(first)).resolves.toMatchObject({ status: 'applied' })
      await expect(get(second)).resolves.toMatchObject({ status: 'planned' })
      await expect(items.pendingLogs(handoverId)).resolves.toEqual([log])
      await expect(items.pendingLogs('999')).resolves.toEqual([])
      await items.acknowledgeLog(handoverId, first, 'another key')
      await expect(items.pendingLogs(handoverId)).resolves.toEqual([log])
      await items.acknowledgeLog(handoverId, first, log.key)
      await expect(items.pendingLogs(handoverId)).resolves.toEqual([])
    })

    test('what a person inherited is every item moved to them, across handovers, and nothing still planned', async () => {
      const repositories = await make()
      const { items, handovers } = repositories
      const first = await plannedItems(repositories, ['1', '2', '3'])
      const [moved = '', planned = '', toSomeoneElse = ''] = first.itemIds
      const { handover: second } = await handovers.start(leaver('712020:second-leaver'))
      await items.save(second.id, 'admin', [page('900')])
      const [secondPage] = await items.list(second.id, 'confluence', null, 'admin')
      const applied = { status: 'applied' as const, reason: null, previousOwner: '712020:leaver' }
      await items.choose(first.handoverId, moved, '712020:sam')
      await items.choose(first.handoverId, planned, '712020:sam')
      await items.choose(first.handoverId, toSomeoneElse, '712020:ana')
      await items.choose(second.id, secondPage?.id ?? '', '712020:sam')
      await items.record(first.handoverId, moved, applied, owed(first.handoverId, moved))
      await items.record(
        first.handoverId,
        toSomeoneElse,
        applied,
        owed(first.handoverId, toSomeoneElse),
      )
      const secondId = secondPage?.id ?? ''
      await items.record(second.id, secondId, applied, owed(second.id, secondId))

      const inherited = await items.inheritedBy('712020:sam', 10)

      expect(inherited.map(({ handoverId, refId }) => ({ handoverId, refId }))).toEqual(
        expect.arrayContaining([
          { handoverId: first.handoverId, refId: '1' },
          { handoverId: second.id, refId: '900' },
        ]),
      )
      expect(inherited).toHaveLength(2)
      expect(inherited[0]).toMatchObject({ successor: '712020:sam', status: 'applied' })
      await expect(items.inheritedBy('712020:sam', 1)).resolves.toHaveLength(1)
      await expect(items.inheritedBy('712020:nobody', 10)).resolves.toEqual([])
    })

    test('items are found by exact title within one handover, as their finder may see them', async () => {
      const { items, handovers } = await make()
      const { handover } = await handovers.start(leaver('712020:titled'))
      const { handover: other } = await handovers.start(leaver('712020:other'))
      await items.save(handover.id, 'admin', [
        workItem('1', 'Rotate keys'),
        workItem('2', 'Rotate keys'),
        workItem('3', 'rotate keys'),
        page('4'),
      ])
      await items.save(handover.id, 'preparer', [workItem('5', 'Runbook')])
      await items.save(other.id, 'admin', [workItem('6', 'Runbook')])

      const refIds = async (titles: string[], seenBy: 'admin' | 'preparer', limit = 10) =>
        (await items.titled(handover.id, titles, seenBy, limit)).map(({ refId }) => refId).sort()

      await expect(refIds(['Rotate keys'], 'admin')).resolves.toEqual(['1', '2'])
      await expect(refIds(['Rotate keys', 'Page 4', 'Runbook'], 'admin')).resolves.toEqual([
        '1',
        '2',
        '4',
        '5',
      ])
      await expect(refIds(['Rotate keys', 'Runbook'], 'preparer')).resolves.toEqual(['5'])
      await expect(refIds(['Rotate keys'], 'admin', 1)).resolves.toHaveLength(1)
      await expect(refIds(['Nothing like it'], 'admin')).resolves.toEqual([])
      await expect(refIds([], 'admin')).resolves.toEqual([])
    })

    test('the tally groups items by mode, inclusion, status, choice and flag', async () => {
      const repositories = await make()
      const { handoverId, itemIds } = await plannedItems(repositories, ['1', '2', '3'])
      const [first = '', second = ''] = itemIds
      await repositories.items.choose(handoverId, first, '712020:sam')
      await repositories.items.choose(handoverId, second, '712020:sam')
      await repositories.items.flag(handoverId, second, 'planned', 'inactive')

      const tally = await repositories.items.tally(handoverId, 'admin')

      expect(tally).toHaveLength(3)
      expect(tally).toEqual(
        expect.arrayContaining([
          {
            mode: 'auto',
            included: true,
            status: 'planned',
            chosen: true,
            flagged: false,
            count: 1,
          },
          {
            mode: 'auto',
            included: true,
            status: 'planned',
            chosen: true,
            flagged: true,
            count: 1,
          },
          {
            mode: 'auto',
            included: true,
            status: 'planned',
            chosen: false,
            flagged: false,
            count: 1,
          },
        ]),
      )
    })

    test('who gets what counts the included automatic items per successor, most first', async () => {
      const repositories = await make()
      const { handoverId, itemIds } = await plannedItems(repositories, ['1', '2', '3', '4'])
      const [a = '', b = '', c = '', d = ''] = itemIds
      await repositories.items.choose(handoverId, a, '712020:ana')
      await repositories.items.choose(handoverId, b, '712020:sam')
      await repositories.items.choose(handoverId, c, '712020:sam')
      await repositories.items.choose(handoverId, d, '712020:bo')
      await repositories.items.include(handoverId, d, false)

      await expect(repositories.items.successors(handoverId, 'admin', null)).resolves.toEqual([
        { accountId: '712020:sam', count: 2 },
        { accountId: '712020:ana', count: 1 },
      ])
      await expect(repositories.items.countSuccessors(handoverId, 'admin')).resolves.toBe(2)
    })

    test('who gets what is read a page at a time, and reaches every successor once', async () => {
      const repositories = await make()
      const people = Array.from(
        { length: 2 * successorPageSize + 3 },
        (_, index) => `712020:person-${String(index).padStart(3, '0')}`,
      )
      const { handoverId, itemIds } = await savedItems(
        repositories,
        people.slice(0, 100).map((_, index) => String(index)),
      )
      await repositories.items.save(
        handoverId,
        'admin',
        people.slice(0, 5).map((_, index) => page(String(index))),
      )
      const pages = await repositories.items.list(handoverId, 'confluence', null, 'admin')
      const all = [...itemIds, ...pages.map(({ id }) => id)]
      for (const [index, itemId] of all.entries()) {
        await repositories.items.choose(handoverId, itemId, people[index % people.length] ?? '')
      }

      const read: SuccessorCount[] = []
      const sizes: number[] = []
      let after: SuccessorCount | null = null
      do {
        const found: SuccessorCount[] = await repositories.items.successors(
          handoverId,
          'admin',
          after,
        )
        read.push(...found)
        sizes.push(found.length)
        after = found.length === successorPageSize ? (found.at(-1) ?? null) : null
      } while (after)

      expect(sizes).toEqual([successorPageSize, successorPageSize, 3])
      expect(read.slice(0, 3)).toEqual([
        { accountId: people[0], count: 2 },
        { accountId: people[1], count: 2 },
        { accountId: people[2], count: 1 },
      ])
      expect(read.map(({ accountId }) => accountId)).toEqual(people)
      await expect(repositories.items.countSuccessors(handoverId, 'admin')).resolves.toBe(
        people.length,
      )
    })

    test('a successor’s items are their included automatic items, by kind then id, up to the limit', async () => {
      const repositories = await make()
      const { handoverId, itemIds } = await plannedItems(repositories, ['1', '2', '3', '4'])
      const [a = '', b = '', c = '', d = ''] = itemIds
      await repositories.items.save(handoverId, 'admin', [page('9')])
      const [pageItem] = await repositories.items.list(handoverId, 'confluence', null, 'admin')
      for (const itemId of [a, b, c, pageItem?.id ?? '']) {
        await repositories.items.choose(handoverId, itemId, '712020:sam')
      }
      await repositories.items.choose(handoverId, d, '712020:ana')
      await repositories.items.include(handoverId, c, false)
      await repositories.items.flag(handoverId, b, 'changed', null)
      const other = await savedItems(repositories, ['1'])
      await repositories.items.choose(other.handoverId, other.itemIds[0] ?? '', '712020:sam')

      const all = await repositories.items.forSuccessor(handoverId, '712020:sam', 50)
      const first = await repositories.items.forSuccessor(handoverId, '712020:sam', 1)

      expect(all.map(({ id }) => id)).toEqual([pageItem?.id, a, b])
      expect(all[2]).toMatchObject({ status: 'changed', successor: '712020:sam' })
      expect(first.map(({ id }) => id)).toEqual([pageItem?.id])
      await expect(repositories.items.forSuccessor(handoverId, '712020:bo', 50)).resolves.toEqual(
        [],
      )
    })

    test('the checklist holds included items to do by hand or not moved, by kind then id', async () => {
      const repositories = await make()
      const { handoverId, itemIds } = await plannedItems(repositories, [
        '1',
        '2',
        '3',
        '4',
        '5',
        '6',
      ])
      const [a = '', b = '', c = '', d = '', e = '', f = ''] = itemIds
      await repositories.items.save(handoverId, 'admin', [
        { ...page('9'), itemType: 'blogpost', mode: 'manual' },
      ])
      const [byHand] = await repositories.items.list(handoverId, 'confluence', null, 'admin')
      await repositories.items.flag(handoverId, a, 'not_visible', 'NOT_VISIBLE')
      await repositories.items.flag(handoverId, b, 'not_allowed', 'NOT_ALLOWED')
      await repositories.items.flag(handoverId, c, 'archived', null)
      await repositories.items.record(
        handoverId,
        d,
        {
          status: 'failed',
          reason: 'REFUSED',
          previousOwner: null,
        },
        owed(handoverId, d),
      )
      await repositories.items.flag(handoverId, e, 'changed', null)
      await repositories.items.flag(handoverId, f, 'not_visible', 'NOT_VISIBLE')
      await repositories.items.include(handoverId, f, false)

      const checklist = await repositories.items.checklist(handoverId, 50)

      expect(checklist.map(({ id }) => id)).toEqual([byHand?.id, a, b, c, d])
      await expect(repositories.items.checklist(handoverId, 2)).resolves.toHaveLength(2)
    })

    test('known names which of the found items are already in the plan', async () => {
      const repositories = await make()
      const { handoverId } = await plannedItems(repositories, ['1', '2'])

      const known = await repositories.items.known(handoverId, [
        workItem('2'),
        workItem('3'),
        page('1'),
      ])

      expect(known).toEqual([{ itemType: 'work_item', refId: '2' }])
      await expect(repositories.items.known(handoverId, [])).resolves.toEqual([])
    })

    test('finding an item again keeps its plan, and takes the mode its kind has now', async () => {
      const repositories = await make()
      const { handoverId, itemIds, get } = await plannedItems(repositories, ['1'])
      const [itemId = ''] = itemIds
      await repositories.items.choose(handoverId, itemId, '712020:sam')

      await repositories.items.save(handoverId, 'admin', [{ ...workItem('1'), mode: 'manual' }])

      await expect(get(itemId)).resolves.toMatchObject({ successor: '712020:sam', mode: 'manual' })
    })
  })

  describe('action log', () => {
    test('an entry added once is written once for its key, however often it is asked for', async () => {
      const { handovers, actionLog } = await make()
      const { handover } = await handovers.start(leaver('712020:leaver'))
      const { key: first, entry } = owed(handover.id, '12')
      const { key: second } = owed(handover.id, '12')

      await actionLog.addOnce(first, entry)
      await actionLog.addOnce(first, entry)
      await expect(actionLog.list(handover.id)).resolves.toEqual([{ ...entry, via: 'screen' }])

      await actionLog.addOnce(second, entry)
      await expect(actionLog.count(handover.id)).resolves.toBe(2)
    })

    test('many entries are written together, and none for an empty list', async () => {
      const { handovers, actionLog } = await make()
      const { handover } = await handovers.start(leaver('712020:leaver'))
      const entries = [
        logged(handover.id, { action: 'exclude', itemId: '12' }),
        logged(handover.id, { action: 'exclude', itemId: '13' }),
      ]

      await actionLog.addMany([])
      await actionLog.addMany(entries)

      const listed = await actionLog.list(handover.id)
      expect(listed.map(({ itemId }) => itemId).sort()).toEqual(['12', '13'])
      expect(listed.every(({ action, via }) => action === 'exclude' && via === 'screen')).toBe(true)
    })

    test('entries list back for their handover only, and are counted', async () => {
      const { handovers, actionLog } = await make()
      const { handover } = await handovers.start(leaver('712020:leaver'))
      const other = (await handovers.start(leaver('712020:other'))).handover
      const entries = [
        logged(handover.id, { action: 'choose', itemId: '12', to: '712020:sam' }),
        logged(handover.id, { action: 'submit' }),
        logged(handover.id, {
          action: 'move',
          itemId: '12',
          result: 'failed',
          from: '712020:leaver',
          to: '712020:sam',
          detail: 'REFUSED',
        }),
      ]

      for (const entry of entries) await actionLog.add(entry)
      await actionLog.add(logged(other.id, { action: 'approve' }))

      const listed = await actionLog.list(handover.id)
      expect(listed).toHaveLength(3)
      expect(listed).toEqual(
        expect.arrayContaining(entries.map((entry) => ({ ...entry, via: 'screen' }))),
      )
      await expect(actionLog.count(handover.id)).resolves.toBe(3)
      await expect(actionLog.count('12345')).resolves.toBe(0)
    })
  })

  describe('changes made through AI', () => {
    test('an entry made through AI is marked so and carries the reason; a screen entry is not', async () => {
      const { handovers, actionLog, actionLogFrom } = await make()
      const { handover } = await handovers.start(leaver('712020:leaver'))
      const throughAi = actionLogFrom({ via: 'ai', reason: 'Sam leads the PAY project now' })

      await actionLog.add(logged(handover.id, { action: 'choose', itemId: '12' }))
      await throughAi.add(logged(handover.id, { action: 'choose', itemId: '13', to: '712020:sam' }))

      const listed = await actionLog.list(handover.id)
      expect(listed.map(({ itemId, via, detail }) => ({ itemId, via, detail }))).toEqual(
        expect.arrayContaining([
          { itemId: '12', via: 'screen', detail: null },
          { itemId: '13', via: 'ai', detail: 'Sam leads the PAY project now' },
        ]),
      )
      expect(listed).toHaveLength(2)
    })

    test('a detail an entry already has is kept over the reason', async () => {
      const { handovers, actionLogFrom } = await make()
      const { handover } = await handovers.start(leaver('712020:leaver'))
      const throughAi = actionLogFrom({ via: 'ai', reason: 'Asked in chat' })

      await throughAi.add(logged(handover.id, { action: 'move', detail: 'REFUSED' }))

      await expect(throughAi.list(handover.id)).resolves.toMatchObject([{ detail: 'REFUSED' }])
    })

    test('changes through AI list newest first, for their handover only, and are counted', async () => {
      const { handovers, actionLog, actionLogFrom } = await make()
      const { handover } = await handovers.start(leaver('712020:leaver'))
      const other = (await handovers.start(leaver('712020:other'))).handover
      const throughAi = actionLogFrom({ via: 'ai', reason: 'Asked in chat' })
      await throughAi.add(logged(handover.id, { action: 'choose', itemId: '1' }))
      await aMomentLater()
      await actionLog.add(logged(handover.id, { action: 'choose', itemId: '2' }))
      await aMomentLater()
      await throughAi.add(logged(handover.id, { action: 'note', itemId: '3' }))
      await throughAi.add(logged(other.id, { action: 'choose', itemId: '4' }))

      const listed = await actionLog.throughAi(handover.id)
      expect(listed.map(({ itemId, action }) => ({ itemId, action }))).toEqual([
        { itemId: '3', action: 'note' },
        { itemId: '1', action: 'choose' },
      ])
      await expect(actionLog.countThroughAi(handover.id)).resolves.toBe(2)
      await expect(actionLog.countThroughAi('12345')).resolves.toBe(0)
    })

    test('the list of changes through AI stops at twenty, and the count does not', async () => {
      const { handovers, actionLog, actionLogFrom } = await make()
      const { handover } = await handovers.start(leaver('712020:leaver'))
      const throughAi = actionLogFrom({ via: 'ai', reason: 'Asked in chat' })
      for (let index = 1; index <= 22; index += 1) {
        await throughAi.add(logged(handover.id, { action: 'choose', itemId: String(index) }))
      }

      const listed = await actionLog.throughAi(handover.id)
      expect(listed).toHaveLength(20)
      await expect(actionLog.countThroughAi(handover.id)).resolves.toBe(22)
    })
  })

  describe('action log tallies', () => {
    test('entries are counted by action and result, for their handover only', async () => {
      const { handovers, actionLog } = await make()
      const { handover } = await handovers.start(leaver('712020:leaver'))
      const other = (await handovers.start(leaver('712020:other'))).handover
      await actionLog.add(logged(handover.id, { action: 'move', result: 'applied' }))
      await actionLog.add(logged(handover.id, { action: 'move', result: 'applied' }))
      await actionLog.add(logged(handover.id, { action: 'move', result: 'changed' }))
      await actionLog.add(logged(handover.id, { action: 'approve' }))
      await actionLog.add(logged(other.id, { action: 'approve' }))

      await expect(actionLog.tally(handover.id)).resolves.toEqual([
        { action: 'approve', result: 'ok', count: 1 },
        { action: 'move', result: 'applied', count: 2 },
        { action: 'move', result: 'changed', count: 1 },
      ])
      await expect(actionLog.tally('12345')).resolves.toEqual([])
    })

    test('the latest entry of an action names who made it, and an action never logged has none', async () => {
      const { handovers, actionLog } = await make()
      const { handover } = await handovers.start(leaver('712020:leaver'))
      const other = (await handovers.start(leaver('712020:other'))).handover
      await actionLog.add(logged(handover.id, { action: 'submit' }))
      await actionLog.add(logged(handover.id, { action: 'approve', actor: '712020:approver' }))
      await actionLog.add(logged(other.id, { action: 'approve', actor: '712020:someone' }))

      await expect(actionLog.latest(handover.id, 'approve')).resolves.toMatchObject({
        actor: '712020:approver',
        action: 'approve',
      })
      await expect(actionLog.latest(handover.id, 'send_back')).resolves.toBeUndefined()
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
    test('a plan holds sample rows when a recorded kind and id match one the reader’s role may list, kept pages included', async () => {
      const { sampleRecords, handovers, items } = await make()
      const { handover } = await handovers.start(leaver('sample-leaver'))
      await expect(sampleRecords.hasPlanRows(handover.id, 'admin')).resolves.toBe(false)
      await sampleRecords.begin(begin(10, 'page'))
      await expect(sampleRecords.hasPlanRows(handover.id, 'admin')).resolves.toBe(false)
      await sampleRecords.markCreated(10, '42')
      await sampleRecords.close(10, 'kept', at)
      await items.save(handover.id, 'admin', [workItem('42')])
      await expect(sampleRecords.hasPlanRows(handover.id, 'admin')).resolves.toBe(false)
      await items.save(handover.id, 'admin', [page('42')])
      await expect(sampleRecords.hasPlanRows(handover.id, 'admin')).resolves.toBe(true)
      await expect(sampleRecords.hasPlanRows(handover.id, 'preparer')).resolves.toBe(false)
      await items.save(handover.id, 'preparer', [page('42')])
      await expect(sampleRecords.hasPlanRows(handover.id, 'preparer')).resolves.toBe(true)
      await expect(sampleRecords.hasPlanRows('999', 'admin')).resolves.toBe(false)
    })

    test('recorded refs survive removal, kept pages and another sample; kind and id both match', async () => {
      const { sampleRecords } = await make()
      await sampleRecords.begin(begin(2))
      await sampleRecords.markCreated(2, '10')
      await sampleRecords.close(2, 'removed', at)
      await sampleRecords.begin(begin(2))
      await sampleRecords.markCreated(2, '11')
      await sampleRecords.close(2, 'not_visible', at)
      await sampleRecords.begin(begin(2))
      await sampleRecords.markCreated(2, '12')
      await sampleRecords.begin(begin(10, 'page'))
      await sampleRecords.markCreated(10, '20')
      await sampleRecords.close(10, 'kept', at)
      await sampleRecords.begin(begin(10, 'page'))
      await sampleRecords.markCreated(10, '20')
      await sampleRecords.begin(begin(3))
      await sampleRecords.close(3, 'not_made', at)
      await sampleRecords.begin(begin(4))
      const refs = [
        { objectType: 'work_item' as const, refId: '10' },
        { objectType: 'work_item' as const, refId: '11' },
        { objectType: 'work_item' as const, refId: '12' },
        { objectType: 'page' as const, refId: '20' },
      ]
      expect(
        (
          await sampleRecords.known([
            ...refs,
            { objectType: 'work_item', refId: '10' },
            { objectType: 'filter', refId: '10' },
            { objectType: 'page', refId: 'missing' },
          ])
        ).sort((x, y) => x.refId.localeCompare(y.refId)),
      ).toEqual(refs)
      await expect(sampleRecords.known([])).resolves.toEqual([])
    })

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

    test('an unresolved attempt stays active beside the next one, and closes by its marker', async () => {
      const { sampleRecords } = await make()
      await sampleRecords.begin(begin(8))
      await sampleRecords.leaveUnresolved(8)
      await sampleRecords.begin({ ...begin(8), marker: 'another' })
      await sampleRecords.markCreated(8, '10200')
      await sampleRecords.leaveUnresolved(8)

      const statusesOf = async () =>
        (await sampleRecords.listActive()).map(({ marker, status, refId }) => ({
          marker,
          status,
          refId,
        }))
      const unresolved = { marker: 'marker-8', status: 'unresolved', refId: null }
      const created = { marker: 'another', status: 'created', refId: '10200' }
      expect(await statusesOf()).toEqual(expect.arrayContaining([unresolved, created]))
      await expect(sampleRecords.countClosedSince(0)).resolves.toEqual({})

      await sampleRecords.close(8, 'removed', at)
      expect(await statusesOf()).toEqual([unresolved])
      await sampleRecords.closeUnresolved('another', 'removed', at)
      expect(await statusesOf()).toEqual([unresolved])
      await sampleRecords.closeUnresolved('marker-8', 'removed', at)
      expect(await statusesOf()).toEqual([])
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
    test('a save says whether it was kept, so nothing is done on the strength of a lost lease', async () => {
      const { steps } = await make()
      const place = { cursor: { n: 1 }, done: false, processed: 1 }
      await steps.takeLease(key, lease('a'))

      await expect(steps.save(key, 'a', place)).resolves.toBe(true)
      await expect(steps.save(key, 'b', { ...place, processed: 2 })).resolves.toBe(false)
      await expect(steps.read(key)).resolves.toEqual(place)
    })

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
