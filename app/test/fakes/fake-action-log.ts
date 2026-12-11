import type { ActionLogPort, LogEntry } from '../../src/platform/db/action-log-port'
import { failureQueue, type FailureQueue } from './failures'

export type FakeActionLog = ActionLogPort &
  FailureQueue<keyof ActionLogPort> & { state: { entries: LogEntry[] } }

export const fakeActionLog = (): FakeActionLog => {
  const state = { entries: [] as LogEntry[] }
  const failures = failureQueue<keyof ActionLogPort>()
  const of = (handoverId: string) =>
    state.entries.filter((entry) => entry.handoverId === handoverId)
  return {
    state,
    failNext: failures.failNext,
    add: (entry) =>
      failures.answer('add', () => {
        state.entries.push(structuredClone(entry))
      }),
    list: (handoverId) => failures.answer('list', () => structuredClone(of(handoverId))),
    count: (handoverId) => failures.answer('count', () => of(handoverId).length),
  }
}
