import type { ClosedStatus, SampleRecord } from '../../platform/db/sample-records-port'
import type { StepJob } from '../../platform/steps/run-slice'
import { AppError, type ErrorCode } from '../../shared/errors'
import { readSampleCursor, sampleStepKey, type RemoveCursor } from './sample-cursor'
import { sampleKindFor, sampleKinds, type SampleContext } from './sample-kinds'
import { sampleObjects } from './sample-objects'
import type { SamplePorts } from './sample-ports'

type Removing = { ports: SamplePorts; context: SampleContext | null; active: SampleRecord[] }

// What an interrupted attempt made, known only by the reference it carries.
const findMade = async (
  { context, active }: Removing,
  { seq, objectType, marker }: SampleRecord,
): Promise<string[]> => {
  const object = sampleObjects.find((each) => each.seq === seq)
  const kind = context && sampleKindFor(objectType, context)
  if (!object || !kind || marker === null) return []
  const recorded = new Set(active.flatMap(({ refId }) => refId ?? []))
  return (await kind.findMade(object, marker)).filter((id) => !recorded.has(id))
}

// Jira answers 400, not 403, to deleting a dashboard someone else owns, such as one a
// handover moved.
const leftFor: ReadonlySet<ErrorCode> = new Set(['NOT_ALLOWED', 'REFUSED'])

const removeObject = async (
  ports: SamplePorts,
  { objectType }: SampleRecord,
  refId: string,
): Promise<ClosedStatus | 'refused'> => {
  const { remove } = sampleKinds[objectType]
  if (remove === 'kept') return 'kept'
  try {
    await remove(ports, refId)
    return 'removed'
  } catch (error) {
    if (error instanceof AppError && error.code === 'NOT_VISIBLE') return 'not_visible'
    if (error instanceof AppError && leftFor.has(error.code)) return 'refused'
    throw error
  }
}

type Left = 'refused' | 'unresolved'

const removeRecorded = async (
  { ports }: Removing,
  record: SampleRecord,
  refId: string,
): Promise<Left | undefined> => {
  const status = await removeObject(ports, record, refId)
  if (status === 'refused') return 'refused'
  await ports.sampleRecords.close(record.seq, status, ports.clock.now())
  return undefined
}

const removeBegun = async (removing: Removing, record: SampleRecord): Promise<Left | undefined> => {
  const { sampleRecords } = removing.ports
  const [refId] = await findMade(removing, record)
  if (refId === undefined) {
    await sampleRecords.leaveUnresolved(record.seq)
    return 'unresolved'
  }
  await sampleRecords.markCreated(record.seq, refId)
  return removeRecorded(removing, record, refId)
}

const removeUnresolved = async (
  removing: Removing,
  record: SampleRecord,
): Promise<Left | undefined> => {
  const { ports } = removing
  const statuses: (ClosedStatus | 'refused')[] = []
  for (const refId of await findMade(removing, record)) {
    statuses.push(await removeObject(ports, record, refId))
  }
  const [status] = statuses
  if (record.marker === null || status === undefined || statuses.includes('refused')) {
    return 'unresolved'
  }
  if (status !== 'refused') {
    await ports.sampleRecords.closeUnresolved(record.marker, status, ports.clock.now())
  }
  return undefined
}

const removeOne = (removing: Removing, record: SampleRecord): Promise<Left | undefined> => {
  if (record.status === 'unresolved') return removeUnresolved(removing, record)
  return record.refId === null
    ? removeBegun(removing, record)
    : removeRecorded(removing, record, record.refId)
}

const placeOf = ({ seq, marker }: SampleRecord) => `${seq}/${marker ?? ''}`

const isLeft = (cursor: RemoveCursor, record: SampleRecord) =>
  record.status === 'unresolved'
    ? cursor.unresolved.includes(placeOf(record))
    : cursor.refused.includes(record.seq)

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
      unresolved: [],
    }
  },
  slice: async (cursor, hasTime) => {
    const context = cursor.plan && { ports, plan: cursor.plan }
    const active = await ports.sampleRecords.listActive()
    const removing = { ports, context, active }
    // Unresolved attempts come first, while the ids of everything recorded are still listed, so
    // none of them is taken for what an interrupted attempt made.
    const toRemove = [
      ...active.filter(({ status }) => status === 'unresolved'),
      ...active.filter(({ status }) => status !== 'unresolved').reverse(),
    ].filter((record) => !isLeft(cursor, record))
    let next = { ...cursor, total: Math.max(cursor.total, active.length) }
    let handled = 0
    for (const record of toRemove) {
      if (handled > 0 && !hasTime()) break
      handled += 1
      const left = await removeOne(removing, record)
      if (left === 'refused') next = { ...next, refused: [...next.refused, record.seq] }
      if (left === 'unresolved') {
        next = { ...next, unresolved: [...next.unresolved, placeOf(record)] }
      }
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
