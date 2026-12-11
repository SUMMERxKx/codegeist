import { migrations } from '../../src/platform/db/migrations'
import type { SchemaPort } from '../../src/platform/db/schema-port'
import { failureQueue, type FailureQueue } from './failures'

export type SchemaState = { applied: string[]; starts: number }

export type FakeSchema = SchemaPort & FailureQueue<keyof SchemaPort> & { state: SchemaState }

const allApplied = () => migrations.map(({ name }) => name)

export const fakeSchema = (applied: string[] = allApplied()): FakeSchema => {
  const state: SchemaState = { applied: [...applied], starts: 0 }
  const failures = failureQueue<keyof SchemaPort>()
  return {
    failNext: failures.failNext,
    state,
    pendingMigrations: () =>
      failures.answer('pendingMigrations', () =>
        migrations.map(({ name }) => name).filter((name) => !state.applied.includes(name)),
      ),
    startMigrations: () =>
      failures.answer('startMigrations', () => {
        state.starts += 1
      }),
  }
}
