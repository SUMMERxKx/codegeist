import type { ClosedStatus, SampleRecord } from '../../platform/db/sample-records-port'
import type { StepJob } from '../../platform/steps/run-slice'
import { AppError, type ErrorCode } from '../../shared/errors'
import { readSampleCursor, sampleStepKey, type RemoveCursor } from './sample-cursor'
import { sampleKindFor, sampleKinds, type SampleContext } from './sample-kinds'
import { sampleObjects } from './sample-objects'
import type { SamplePorts } from './sample-ports'

const findAgain = async (
  context: SampleContext | null,
  record: SampleRecord,
  taken: ReadonlySet<string>,
): Promise<string | undefined> => {
  const object = sampleObjects.find(({ seq }) => seq === record.seq)
  const kind = context && sampleKindFor(record.objectType, context)
  return object && kind ? kind.find(object, taken) : undefined
}

// Jira answers 400, not 403, to deleting a dashboard someone else owns, such as one a
// handover moved.
const leftFor: ReadonlySet<ErrorCode> = new Set(['NOT_ALLOWED', 'REFUSED'])

const removeOne = async (
  ports: SamplePorts,
  context: SampleContext | null,
  record: SampleRecord,
  taken: ReadonlySet<string>,
): Promise<ClosedStatus | 'refused'> => {
  const { remove } = sampleKinds[record.objectType]
  if (remove === 'kept') return 'kept'
  const refId = record.refId ?? (await findAgain(context, record, taken))
  if (refId === undefined) return 'removed'
  try {
    await remove(ports, refId)
    return 'removed'
  } catch (error) {
    if (error instanceof AppError && error.code === 'NOT_VISIBLE') return 'not_visible'
    if (error instanceof AppError && leftFor.has(error.code)) return 'refused'
    throw error
  }
}

export const removeSample = (ports: SamplePorts): StepJob<RemoveCursor> => ({
  key: sampleStepKey,
  begin: async (saved) => {
    const cursor = readSampleCursor(saved?.cursor)
    if (cursor?.job === 'remove' && saved?.done === false) return cursor
    return {
      version: 1,
      job: 'remove',
      plan: cursor?.plan ?? null,
      total: (await ports.sampleRecords.listActive()).length,
      since: ports.clock.now(),
      refused: [],
    }
  },
  slice: async (cursor, hasTime) => {
    const context = cursor.plan && { ports, plan: cursor.plan }
    const active = (await ports.sampleRecords.listActive()).reverse()
    const taken = new Set(active.flatMap(({ refId }) => refId ?? []))
    const toRemove = active.filter(({ seq }) => !cursor.refused.includes(seq))
    let next = { ...cursor, total: Math.max(cursor.total, active.length) }
    let handled = 0
    for (const record of toRemove) {
      if (handled > 0 && !hasTime()) break
      handled += 1
      const status = await removeOne(ports, context, record, taken)
      if (status === 'refused') {
        next = { ...next, refused: [...next.refused, record.seq] }
        continue
      }
      await ports.sampleRecords.close(record.seq, status, ports.clock.now())
    }
    const remaining = toRemove.length - handled
    return {
      cursor: next,
      done: next.total - remaining,
      total: next.total,
      finished: remaining === 0,
    }
  },
})
