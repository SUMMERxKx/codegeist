import { jsmAdapter } from '../../src/platform/atlassian/jsm/jsm-adapter'
import type { JsmPort } from '../../src/platform/atlassian/jsm/jsm-port'
import { recordedHttp, type RecordedHttp, type Recordings } from './recorded-http'

export type FakeJsm = JsmPort & { http: RecordedHttp }

export const fakeJsm = (recordings: Recordings): FakeJsm => {
  const http = recordedHttp(recordings)
  return { ...jsmAdapter(http), http }
}
