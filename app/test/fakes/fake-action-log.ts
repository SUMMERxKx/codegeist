import type { ActionLogPort, LogEntry, LogTally } from '../../src/platform/db/action-log-port'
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
    tally: (handoverId) =>
      failures.answer('tally', () => {
        const tally = new Map<string, LogTally>()
        for (const { action, result } of of(handoverId)) {
          const key = `${action} ${result}`
          const known = tally.get(key) ?? { action, result, count: 0 }
          known.count += 1
          tally.set(key, known)
        }
        return [...tally.keys()].sort().map((key) => tally.get(key) as LogTally)
      }),
    latest: (handoverId, action) =>
      failures.answer('latest', () =>
        structuredClone(of(handoverId).findLast((entry) => entry.action === action)),
      ),
  }
}
