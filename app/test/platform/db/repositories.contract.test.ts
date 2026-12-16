import { describe } from 'vitest'
import { fakeActionLog } from '../../fakes/fake-action-log'
import { fakeHandovers } from '../../fakes/fake-handovers'
import { fakeItems } from '../../fakes/fake-items'
import { fakeSampleRecords } from '../../fakes/fake-sample-records'
import { fakeSettings } from '../../fakes/fake-settings'
import { fakeStepStates } from '../../fakes/fake-step-states'
import { fakeSuggestions } from '../../fakes/fake-suggestions'
import { repositoryContract } from './repositories.contract'

describe('repository contract, in-memory fakes', () => {
  repositoryContract(() => {
    const items = fakeItems()
    const actionLog = fakeActionLog()
    return Promise.resolve({
      settings: fakeSettings(),
      sampleRecords: fakeSampleRecords(items),
      steps: fakeStepStates(),
      handovers: fakeHandovers(items),
      items,
      suggestions: fakeSuggestions(),
      actionLog,
      actionLogFrom: actionLog.from,
    })
  })
})
