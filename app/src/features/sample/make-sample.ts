import type { SampleRecord } from '../../platform/db/sample-records-port'
import type { SavedStep } from '../../platform/db/step-states-port'
import type { StepJob } from '../../platform/steps/run-slice'
import { planSample } from './plan-sample'
import { readSampleCursor, sampleStepKey, type MakeCursor } from './sample-cursor'
import { plannedObjects, type BoundKind } from './sample-kinds'
import type { SampleObject } from './sample-objects'
import type { SamplePorts } from './sample-ports'

const unfinishedMake = (saved: SavedStep | undefined): MakeCursor | undefined => {
  const cursor = readSampleCursor(saved?.cursor)
  return cursor?.job === 'make' && saved?.done === false ? cursor : undefined
}

const makeOne = async (
  ports: SamplePorts,
  me: string,
  object: SampleObject,
  kind: BoundKind,
  record: SampleRecord | undefined,
  taken: ReadonlySet<string>,
): Promise<string> => {
  const found = record ? await kind.find(object, taken) : undefined
  if (!record) {
    await ports.sampleRecords.begin({
      createdBy: me,
      seq: object.seq,
      objectType: object.type,
      parentRef: kind.parentRef,
    })
  }
  const refId = found ?? (await kind.create(object))
  await ports.sampleRecords.markCreated(object.seq, refId)
  return refId
}

export const makeSample = (ports: SamplePorts): StepJob<MakeCursor> => ({
  key: sampleStepKey,
  begin: async (saved) =>
    unfinishedMake(saved) ?? { version: 1, job: 'make', plan: await planSample(ports) },
  slice: async (cursor, hasTime) => {
    const context = { ports, plan: cursor.plan }
    const planned = plannedObjects(context)
    const records = new Map((await ports.sampleRecords.listActive()).map((r) => [r.seq, r]))
    const taken = new Set([...records.values()].flatMap(({ refId }) => refId ?? []))
    const isMade = ({ object }: { object: SampleObject }) =>
      records.get(object.seq)?.status === 'created'
    let madeNow = 0
    for (const { object, kind } of planned.filter((next) => !isMade(next))) {
      if (madeNow > 0 && !hasTime()) break
      const record = records.get(object.seq)
      const refId = await makeOne(ports, cursor.plan.me.accountId, object, kind, record, taken)
      taken.add(refId)
      records.set(object.seq, {
        seq: object.seq,
        objectType: object.type,
        refId,
        parentRef: kind.parentRef,
        createdBy: cursor.plan.me.accountId,
        status: 'created',
      })
      madeNow += 1
    }
    const done = planned.filter(isMade).length
    return { cursor, done, total: planned.length, finished: done === planned.length }
  },
})
