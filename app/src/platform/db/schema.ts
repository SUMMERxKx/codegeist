import { Queue } from '@forge/events'
import { ForgeSQLAPIError, migrationRunner } from '@forge/sql'
import { migrations } from './migrations'
import type { SchemaPort } from './schema-port'

export const migrationQueueKey = 'schema-migrations'

const retryWindowMs = 60_000
const retryPauseMs = 5_000

const runner = migrations.reduce(
  (queued, { name, statement }) => queued.enqueue(name, statement),
  migrationRunner,
)

const appliedMigrations = async () => {
  try {
    return await runner.list()
  } catch (error) {
    if (error instanceof ForgeSQLAPIError) return []
    throw error
  }
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export const schema: SchemaPort & { runMigrations: () => Promise<string[]> } = {
  pendingMigrations: async () => {
    const applied = new Set((await appliedMigrations()).map(({ name }) => name))
    return migrations.map(({ name }) => name).filter((name) => !applied.has(name))
  },

  startMigrations: async () => {
    await new Queue({ key: migrationQueueKey }).push({ body: {} })
  },

  // Forge SQL allows 25 DDL statements a minute per install, so a busy install
  // retries for a minute before handing the event back to the queue to retry.
  runMigrations: async () => {
    const giveUpAt = Date.now() + retryWindowMs
    for (;;) {
      try {
        return await runner.run()
      } catch (error) {
        if (Date.now() > giveUpAt) throw error
        await pause(retryPauseMs)
      }
    }
  },
}
