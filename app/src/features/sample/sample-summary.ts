import type { SampleObjectType } from '../../platform/db/sample-records-port'
import type { SkipReason } from './plan-sample'
import { readSampleCursor, sampleStepKey } from './sample-cursor'
import { sampleObjects } from './sample-objects'
import type { SamplePorts } from './sample-ports'

export type SampleCount = { type: SampleObjectType; count: number }

export type SampleSummary = {
  job: 'none' | 'make' | 'remove'
  finished: boolean
  made: SampleCount[]
  places: { project: string | null; space: string | null; serviceProject: string | null }
  skipped: SkipReason[]
  kept: number
  notVisible: number
}

const objectTypes = [...new Set(sampleObjects.map(({ type }) => type))]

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
  const plan = cursor?.plan ?? null
  const made = active.filter(({ status }) => status === 'created')
  return {
    job: cursor?.job ?? 'none',
    finished: saved?.done ?? false,
    made: objectTypes
      .map((type) => ({ type, count: made.filter((record) => record.objectType === type).length }))
      .filter(({ count }) => count > 0),
    places: {
      project: named(plan?.project ?? null),
      space: named(plan?.space ?? null),
      serviceProject: named(
        plan?.desk ? { name: plan.desk.projectName, key: plan.desk.projectKey } : null,
      ),
    },
    skipped: cursor?.job === 'make' ? cursor.plan.skipped : [],
    kept: cursor?.job === 'remove' ? cursor.kept : 0,
    notVisible: cursor?.job === 'remove' ? cursor.notVisible : 0,
  }
}
