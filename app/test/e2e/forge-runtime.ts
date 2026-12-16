import { MigrationRunner } from '@forge/sql/out/migration'
import type { SqlClient } from '@forge/sql/out/sql'
import type { Connection } from 'mysql2/promise'
import { vi } from 'vitest'
import type { DevSite } from '../fakes/dev-site'
import { forgeSqlClient } from '../platform/db/tidb'

const state = vi.hoisted(() => ({
  connection: null as Connection | null,
  site: null as DevSite | null,
  queued: 0,
}))

export const runtime = state

export const site = (): DevSite => {
  if (!runtime.site) throw new Error('No site for this journey')
  return runtime.site
}

export const connection = (): Connection => {
  if (!runtime.connection) throw new Error('No database for this journey')
  return runtime.connection
}

vi.mock('@forge/sql', async (actual) => {
  const real = await actual<typeof import('@forge/sql')>()
  // Forge answers a statement the database refuses with its own error, such as for a missing table.
  const asForge = async <Answer>(answer: Promise<Answer>): Promise<Answer> => {
    try {
      return await answer
    } catch (error) {
      throw new real.ForgeSQLAPIError(
        { status: 400, statusText: 'Bad Request', traceId: null },
        { code: 'SQL_EXECUTION_ERROR', message: String(error), suggestion: '' },
      )
    }
  }
  const client = {
    executeDDL: (query: string) => asForge(forgeSqlClient(connection()).executeDDL(query)),
    prepare: (query: string) => ({
      bindParams: (...params: unknown[]) => ({
        execute: () =>
          asForge(
            forgeSqlClient(connection())
              .prepare(query)
              .bindParams(...params)
              .execute(),
          ),
      }),
    }),
  }
  return {
    ...real,
    sql: client,
    migrationRunner: new MigrationRunner(client as unknown as SqlClient),
  }
})

vi.mock('@forge/events', () => ({
  Queue: class {
    push() {
      runtime.queued += 1
      return Promise.resolve({ jobId: 'job' })
    }
  },
}))

vi.mock('../../src/platform/atlassian/product-ports-as-user', () => ({
  productPortsAsUser: () => {
    const { jira, confluence, jsm, graph } = site()
    return { jira, confluence, jsm, graph }
  },
}))

vi.mock('../../src/shared/clock', () => ({
  systemClock: {
    now: () => site().clock.now(),
    pause: (ms: number) => site().clock.pause(ms),
  },
}))

vi.stubGlobal('__forge_runtime__', {
  appContext: {
    appId: '2668b3ed-7b2c-48f9-8da0-f56cb001535b',
    environmentId: '00000000-0000-4000-8000-000000000001',
    installationId: '00000000-0000-4000-8000-000000000002',
  },
  lambdaContext: { getRemainingTimeInMillis: () => 25_000 },
})
