import { describe } from 'vitest'
import { fakeSampleRecords } from '../../fakes/fake-sample-records'
import { fakeSettings } from '../../fakes/fake-settings'
import { fakeStepStates } from '../../fakes/fake-step-states'
import { repositoryContract } from './repositories.contract'

describe('repository contract, in-memory fakes', () => {
  repositoryContract(() =>
    Promise.resolve({
      settings: fakeSettings(),
      sampleRecords: fakeSampleRecords(),
      steps: fakeStepStates(),
    }),
  )
})
