import { randomUUID } from 'node:crypto'
import { turnedDown } from '../../platform/atlassian/turned-down'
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

const newMarker = (): string => randomUUID().slice(-12)

type Making = {
  ports: SamplePorts
  me: string
  object: SampleObject
  kind: BoundKind
  records: SampleRecord[]
}

const begin = ({ ports, me, object, kind }: Making, marker: string) =>
  ports.sampleRecords.begin({
    createdBy: me,
    seq: object.seq,
    objectType: object.type,
    parentRef: kind.parentRef,
    marker,
  })

// Only an object carrying this record's reference is taken for the one an interrupted attempt
// asked for. A name match alone may be something a person made.
const madeBefore = async (
  { object, kind, records }: Making,
  { marker }: SampleRecord,
): Promise<string | undefined> => {
  if (marker === null) return undefined
  const recorded = new Set(records.flatMap(({ refId }) => refId ?? []))
  return (await kind.findMade(object, marker)).find((id) => !recorded.has(id))
}

const isNoted = (records: SampleRecord[], { marker }: SampleRecord) =>
  marker !== null && records.some((each) => each.status === 'unresolved' && each.marker === marker)

// A page an earlier sample left in place is used again, known by its recorded id.
const keptPage = async (
  { ports, object }: Making,
  holders: string[],
): Promise<string | undefined> => {
  if (object.type !== 'page') return undefined
  const pages = holders.map((refId) => ({ objectType: 'page' as const, refId }))
  return (await ports.sampleRecords.known(pages))[0]?.refId
}

const makeOne = async (making: Making): Promise<void> => {
  const { ports, object, kind, records } = making
  const { sampleRecords, clock } = ports
  const begun = records.find(({ seq, status }) => seq === object.seq && status === 'creating')
  const recovered = begun && (await madeBefore(making, begun))
  if (recovered !== undefined) {
    await sampleRecords.markCreated(object.seq, recovered)
    return
  }
  const holders = await kind.nameHolders(object)
  const kept = await keptPage(making, holders)
  const marker = begun?.marker ?? newMarker()
  // The interrupted attempt is noted once, so Remove sample can look for its object again, and
  // further attempts reuse the open record and its reference.
  if (begun === undefined || !isNoted(records, begun)) {
    if (begun !== undefined) await sampleRecords.leaveUnresolved(object.seq)
    await begin(making, marker)
  }
  try {
    const refId = kept ?? (await kind.create(object, marker, holders.length > 0))
    await sampleRecords.markCreated(object.seq, refId)
  } catch (error) {
    if (turnedDown(error)) await sampleRecords.close(object.seq, 'not_made', clock.now())
    throw error
  }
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
    const records = await ports.sampleRecords.listActive()
    const made = new Set(records.filter(({ status }) => status === 'created').map(({ seq }) => seq))
    const isMade = ({ object }: { object: SampleObject }) => made.has(object.seq)
    let handled = 0
    for (const { object, kind } of plannedObjects({ ports, plan }).filter(
      (next) => !isMade(next),
    )) {
      if (handled > 0 && !hasTime()) break
      handled += 1
      try {
        await makeOne({ ports, me: plan.me.accountId, object, kind, records })
        made.add(object.seq)
      } catch (error) {
        if (object.type !== 'request' || !isRefusal(error)) throw error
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
