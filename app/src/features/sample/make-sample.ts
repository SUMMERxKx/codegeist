import type { SampleRecord } from '../../platform/db/sample-records-port'
import type { SavedStep } from '../../platform/db/step-states-port'
import type { StepJob } from '../../platform/steps/run-slice'
import { AppError } from '../../shared/errors'
import { planSample, type SamplePlan } from './plan-sample'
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

const isRefusal = (error: unknown): boolean =>
  error instanceof AppError && (error.code === 'REFUSED' || error.code === 'NOT_ALLOWED')

// The request is the one part a site can turn down for reasons Handover cannot see, such as a
// form on the request type, so a refusal skips it instead of stopping the sample.
const withoutRequest = (plan: SamplePlan): SamplePlan => ({
  ...plan,
  desk: null,
  skipped: [...plan.skipped, 'REQUEST_REFUSED'],
})

export const makeSample = (ports: SamplePorts): StepJob<MakeCursor> => ({
  key: sampleStepKey,
  begin: async (saved) =>
    unfinishedMake(saved) ?? { version: 1, job: 'make', plan: await planSample(ports) },
  slice: async (cursor, hasTime) => {
    let plan = cursor.plan
    const records = new Map((await ports.sampleRecords.listActive()).map((r) => [r.seq, r]))
    const taken = new Set([...records.values()].flatMap(({ refId }) => refId ?? []))
    const isMade = ({ object }: { object: SampleObject }) =>
      records.get(object.seq)?.status === 'created'
    let handled = 0
    for (const { object, kind } of plannedObjects({ ports, plan }).filter(
      (next) => !isMade(next),
    )) {
      if (handled > 0 && !hasTime()) break
      handled += 1
      const record = records.get(object.seq)
      try {
        const refId = await makeOne(ports, plan.me.accountId, object, kind, record, taken)
        taken.add(refId)
        records.set(object.seq, {
          seq: object.seq,
          objectType: object.type,
          refId,
          parentRef: kind.parentRef,
          createdBy: plan.me.accountId,
          status: 'created',
        })
      } catch (error) {
        if (object.type !== 'request' || !isRefusal(error)) throw error
        await ports.sampleRecords.close(object.seq, 'not_made', ports.clock.now())
        plan = withoutRequest(plan)
      }
    }
    const planned = plannedObjects({ ports, plan })
    const done = planned.filter(isMade).length
    return {
      cursor: { ...cursor, plan },
      done,
      total: planned.length,
      finished: done === planned.length,
    }
  },
})
