import type {
  ActionLogPort,
  LogEntry,
  LogSource,
  LogTally,
  NewLogEntry,
} from '../../src/platform/db/action-log-port'
import { throughAiLimit } from '../../src/platform/db/action-log'
import { failureQueue, type FailureQueue } from './failures'

export type FakeActionLog = ActionLogPort &
  FailureQueue<keyof ActionLogPort> & {
    state: { entries: LogEntry[] }
    from: (source: LogSource) => FakeActionLog
  }

const latestFirst = <Entry>(entries: Entry[]) => [...entries].reverse()

export const fakeActionLog = (
  source: LogSource = { via: 'screen' },
  state: { entries: LogEntry[]; keys: Set<string> } = { entries: [], keys: new Set() },
): FakeActionLog => {
  const failures = failureQueue<keyof ActionLogPort>()
  const of = (handoverId: string) =>
    state.entries.filter((entry) => entry.handoverId === handoverId)
  const throughAi = (handoverId: string) => of(handoverId).filter(({ via }) => via === 'ai')
  const write = (entry: NewLogEntry) => {
    state.entries.push({
      ...structuredClone(entry),
      via: source.via,
      detail: entry.detail ?? (source.via === 'ai' ? source.reason : null),
    })
  }
  return {
    state,
    from: (other) => fakeActionLog(other, state),
    failNext: failures.failNext,
    add: (entry) =>
      failures.answer('add', () => {
        write(entry)
      }),
    addMany: (entries) =>
      failures.answer('addMany', () => {
        entries.forEach(write)
      }),
    addOnce: (key, entry) =>
      failures.answer('addOnce', () => {
        if (state.keys.has(key)) return
        state.keys.add(key)
        write(entry)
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
    throughAi: (handoverId) =>
      failures.answer('throughAi', () =>
        structuredClone(latestFirst(throughAi(handoverId)).slice(0, throughAiLimit)),
      ),
    countThroughAi: (handoverId) =>
      failures.answer('countThroughAi', () => throughAi(handoverId).length),
  }
}
