import type { SampleObjectType, SampleRecord } from '../../platform/db/sample-records-port'
import type { SkipReason } from './plan-sample'
import { readSampleCursor, sampleStepKey } from './sample-cursor'
import { sampleObjects } from './sample-objects'
import type { SamplePorts } from './sample-ports'

export type SampleCount = { type: SampleObjectType; count: number }

export type NamedCount = SampleCount & { name: string }

export type SampleSummary = {
  job: 'none' | 'make' | 'remove'
  finished: boolean
  made: SampleCount[]
  places: { project: string | null; space: string | null; serviceProject: string | null }
  skipped: SkipReason[]
  kept: number
  notVisible: number
  refused: NamedCount[]
  unresolved: NamedCount[]
}

const objectTypes = [...new Set(sampleObjects.map(({ type }) => type))]

type Place = keyof SampleSummary['places']

const placeOf: Record<SampleObjectType, Place> = {
  component: 'project',
  work_item: 'project',
  filter: 'project',
  dashboard: 'project',
  page: 'space',
  request: 'serviceProject',
}

// The first object of each type names it: the component, the first work item, the filter.
const firstNames = Object.fromEntries(
  [...sampleObjects].reverse().map(({ type, name }) => [type, name]),
) as Record<SampleObjectType, string>

const countsOf = (records: SampleRecord[]): SampleCount[] =>
  objectTypes
    .map((type) => ({ type, count: records.filter((record) => record.objectType === type).length }))
    .filter(({ count }) => count > 0)

const namedCountsOf = (records: SampleRecord[]): NamedCount[] =>
  countsOf(records).map((count) => ({ ...count, name: firstNames[count.type] }))

const named = (place: { name: string; key: string } | null) =>
  place && `${place.name} (${place.key})`

export const getSampleSummary = async (
  ports: Pick<SamplePorts, 'steps' | 'sampleRecords'>,
): Promise<SampleSummary> => {
  const [saved, active] = await Promise.all([
    ports.steps.read(sampleStepKey),
    ports.sampleRecords.listActive(),
  ])
  const cursor = readSampleCursor(saved?.cursor)
  const closed =
    cursor?.job === 'remove' ? await ports.sampleRecords.countClosedSince(cursor.since) : {}
  const plan = cursor?.plan ?? null
  const made = active.filter(({ status }) => status === 'created')
  const refusedSeqs = cursor?.job === 'remove' ? cursor.refused : []
  const holds = new Set(made.map(({ objectType }) => placeOf[objectType]))
  const where = (place: Place, value: { name: string; key: string } | null) =>
    holds.has(place) ? named(value) : null
  return {
    job: cursor?.job ?? 'none',
    finished: saved?.done ?? false,
    made: countsOf(made),
    places: {
      project: where('project', plan?.project ?? null),
      space: where('space', plan?.space ?? null),
      serviceProject: where(
        'serviceProject',
        plan?.desk ? { name: plan.desk.projectName, key: plan.desk.projectKey } : null,
      ),
    },
    skipped: cursor?.job === 'make' ? cursor.plan.skipped : [],
    kept: closed.kept ?? 0,
    notVisible: closed.not_visible ?? 0,
    refused: namedCountsOf(made.filter(({ seq }) => refusedSeqs.includes(seq))),
    unresolved: namedCountsOf(active.filter(({ status }) => status === 'unresolved')),
  }
}
