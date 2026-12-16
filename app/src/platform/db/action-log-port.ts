import type { ItemStatus } from './items-port'

export type LogAction =
  | 'start'
  | 'choose'
  | 'include'
  | 'exclude'
  | 'note'
  | 'default'
  | 'submit'
  | 'send_back'
  | 'approve'
  | 'move'
  | 'retry'
  | 'check'
  | 'cancel'
  | 'change_preparer'
  | 'request_note'

export type LogResult = 'ok' | ItemStatus

export type Via = 'screen' | 'ai'

// Where the changes of one call come from. A change made through AI carries the reason the AI
// gave, which the approving admin reads.
export type LogSource = { via: 'screen' } | { via: 'ai'; reason: string | null }

export type NewLogEntry = {
  handoverId: string
  itemId: string | null
  actor: string
  action: LogAction
  result: LogResult
  from: string | null
  to: string | null
  detail: string | null
}

export type LogEntry = NewLogEntry & { via: Via }

export type LogTally = { action: LogAction; result: LogResult; count: number }

export type ActionLogPort = {
  add: (entry: NewLogEntry) => Promise<void>
  addMany: (entries: NewLogEntry[]) => Promise<void>
  addOnce: (key: string, entry: NewLogEntry) => Promise<void>
  list: (handoverId: string) => Promise<LogEntry[]>
  count: (handoverId: string) => Promise<number>
  tally: (handoverId: string) => Promise<LogTally[]>
  latest: (handoverId: string, action: LogAction) => Promise<LogEntry | undefined>
  throughAi: (handoverId: string) => Promise<LogEntry[]>
  countThroughAi: (handoverId: string) => Promise<number>
}
