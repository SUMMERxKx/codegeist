import { jsmAdapter } from '../../src/platform/atlassian/jsm/jsm-adapter'
import type { JsmPort, ServiceDesk } from '../../src/platform/atlassian/jsm/jsm-port'
import { failureQueue, type FailureQueue } from './failures'
import { recordedHttp, type Recordings } from './recorded-http'

export type JsmState = { serviceDesks: ServiceDesk[] }

export type FakeJsm = JsmPort & FailureQueue<keyof JsmPort> & { state: JsmState }

export const fakeJsm = (initial: JsmState): FakeJsm => {
  const state = structuredClone(initial)
  const failures = failureQueue<keyof JsmPort>()
  return {
    failNext: failures.failNext,
    state,
    listServiceDesks: (max) =>
      failures.answer('listServiceDesks', () =>
        state.serviceDesks.slice(0, max).map((desk) => ({ ...desk })),
      ),
  }
}

export const jsmStateFrom = async (recordings: Recordings): Promise<JsmState> => ({
  serviceDesks: await jsmAdapter(recordedHttp(recordings)).listServiceDesks(100),
})
