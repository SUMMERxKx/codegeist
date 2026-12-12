import type { ItemStatus } from './items-port'

export type LogAction =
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

export type LogEntry = {
  handoverId: string
  itemId: string | null
  actor: string
  action: LogAction
  result: LogResult
  from: string | null
  to: string | null
  detail: string | null
}

export type LogTally = { action: LogAction; result: LogResult; count: number }

export type ActionLogPort = {
  add: (entry: LogEntry) => Promise<void>
  list: (handoverId: string) => Promise<LogEntry[]>
  count: (handoverId: string) => Promise<number>
  tally: (handoverId: string) => Promise<LogTally[]>
  latest: (handoverId: string, action: LogAction) => Promise<LogEntry | undefined>
}
