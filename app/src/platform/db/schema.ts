import { Queue } from '@forge/events'
import { ForgeSQLAPIError, migrationRunner } from '@forge/sql'
import { forgeSql } from './forge-sql'
import { enqueueAll, migrations } from './migrations'
import type { SchemaPort } from './schema-port'

const migrationQueueKey = 'schema-migrations'

const retryWindowMs = 60_000
const retryPauseMs = 5_000

const runner = enqueueAll(migrationRunner)

// The runner's own list goes through the DDL endpoint, which allows 25 calls a minute. This is read
// on every call to Handover, so it is an ordinary query.
const appliedMigrations = async () => {
  try {
    return (await forgeSql.select('SELECT name FROM __migrations', [])).map((row) => row['name'])
  } catch (error) {
    if (error instanceof ForgeSQLAPIError) return []
    throw error
  }
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const pendingMigrations = async () => {
  const applied = new Set<unknown>(await appliedMigrations())
  return migrations.map(({ name }) => name).filter((name) => !applied.has(name))
}

export const schema: SchemaPort & { runMigrations: () => Promise<string[]> } = {
  pendingMigrations,

  startMigrations: async () => {
    await new Queue({ key: migrationQueueKey }).push({ body: {} })
  },

  // Forge SQL allows 25 DDL statements a minute per install, so a busy install
  // retries for a minute before handing the event back to the queue to retry.
  runMigrations: async () => {
    const giveUpAt = Date.now() + retryWindowMs
    for (;;) {
      try {
        // Several calls can each have queued a run. Once one of them is done, the rest stop here.
        if ((await pendingMigrations()).length === 0) return []
        return await runner.run()
      } catch (error) {
        if (Date.now() > giveUpAt) throw error
        await pause(retryPauseMs)
      }
    }
  },
}
