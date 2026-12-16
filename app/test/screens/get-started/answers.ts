import type { SampleSummary } from '../../../src/features/sample/sample-summary'
import type { Readiness } from '../../../src/features/setup/check-readiness'

export const readySite: Readiness = {
  confluence: { state: 'ready', reason: 'CONNECTED', count: 0, names: [] },
  teamworkGraph: { state: 'ready', reason: 'ANSWERS', count: 2, names: [] },
  otherUsers: { state: 'ready', reason: 'FOUND', count: 2, names: [] },
  serviceProjects: { state: 'ready', reason: 'FOUND', count: 1, names: ['IT Help (ITH)'] },
  database: { state: 'ready', reason: 'READY', count: 0, names: [] },
}

export const noSample: SampleSummary = {
  job: 'none',
  finished: false,
  made: [],
  places: { project: null, space: null, serviceProject: null },
  skipped: [],
  kept: 0,
  notVisible: 0,
  refused: [],
  unresolved: [],
}
