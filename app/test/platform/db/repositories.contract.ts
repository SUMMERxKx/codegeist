import { describe, expect, test } from 'vitest'
import type { SampleRecordsPort } from '../../../src/platform/db/sample-records-port'
import type { SettingsPort } from '../../../src/platform/db/settings-port'
import type { StepKey, StepStatesPort } from '../../../src/platform/db/step-states-port'

export type Repositories = {
  settings: SettingsPort
  sampleRecords: SampleRecordsPort
  steps: StepStatesPort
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

export const repositoryContract = (make: () => Promise<Repositories>): void => {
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
