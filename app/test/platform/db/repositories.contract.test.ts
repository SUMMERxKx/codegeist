import { describe } from 'vitest'
import { fakeHandovers } from '../../fakes/fake-handovers'
import { fakeItems } from '../../fakes/fake-items'
import { fakeSampleRecords } from '../../fakes/fake-sample-records'
import { fakeSettings } from '../../fakes/fake-settings'
import { fakeStepStates } from '../../fakes/fake-step-states'
import { repositoryContract } from './repositories.contract'

describe('repository contract, in-memory fakes', () => {
  repositoryContract(() => {
    const items = fakeItems()
    return Promise.resolve({
      settings: fakeSettings(),
      sampleRecords: fakeSampleRecords(),
      steps: fakeStepStates(),
      handovers: fakeHandovers(items),
      items,
    })
  })
})
