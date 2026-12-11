import type { ErrorCode } from './errors'

export type Step =
  | { state: 'running'; done: number; total: number }
  | { state: 'done'; done: number; total: number }
  | { state: 'paused'; until: string }
  | { state: 'busy' }
  | { state: 'failed'; code: ErrorCode }
