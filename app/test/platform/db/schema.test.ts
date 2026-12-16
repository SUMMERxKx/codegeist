import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { migrations } from '../../../src/platform/db/migrations'

const forge = vi.hoisted(() => {
  class ForgeSQLAPIError extends Error {}
  const runner = {
    enqueued: [] as string[],
    enqueue(name: string) {
      runner.enqueued.push(name)
      return runner
    },
    run: vi.fn(),
  }
  const recorded = vi.fn()
  const queries: string[] = []
  const sql = {
    prepare: (query: string) => {
      queries.push(query)
      return { bindParams: () => ({ execute: recorded }) }
    },
  }
  const pushed: { key: string; events: unknown }[] = []
  class Queue {
    constructor(private readonly params: { key: string }) {}
    push(events: unknown) {
      pushed.push({ key: this.params.key, events })
      return Promise.resolve({ jobId: 'job-1' })
    }
  }
  return { ForgeSQLAPIError, runner, recorded, queries, sql, pushed, Queue }
})

vi.mock('@forge/sql', () => ({
  migrationRunner: forge.runner,
  sql: forge.sql,
  ForgeSQLAPIError: forge.ForgeSQLAPIError,
}))
vi.mock('@forge/events', () => ({ Queue: forge.Queue }))

const { schema } = await import('../../../src/platform/db/schema')

const names = migrations.map(({ name }) => name)
const appliedRows = (count: number) => ({
  rows: names.slice(0, count).map((name) => ({ name })),
})

beforeEach(() => {
  forge.recorded.mockReset().mockResolvedValue({ rows: [] })
  forge.runner.run.mockReset()
  forge.pushed.length = 0
})

afterEach(() => {
  vi.useRealTimers()
})

describe('schema', () => {
  test('hands every migration to the Forge runner in order', () => {
    expect(forge.runner.enqueued).toEqual(names)
  })

  test('pending migrations are those the runner has not recorded', async () => {
    forge.recorded.mockResolvedValue(appliedRows(7))

    await expect(schema.pendingMigrations()).resolves.toEqual(names.slice(7))
  })

  test('reading the record is an ordinary query, since DDL calls are limited to 25 a minute', async () => {
    forge.queries.length = 0
    await schema.pendingMigrations()

    expect(forge.queries).toEqual(['SELECT name FROM __migrations'])
  })

  test('a run queued twice does nothing once the other one is done', async () => {
    forge.recorded.mockResolvedValue(appliedRows(names.length))

    await expect(schema.runMigrations()).resolves.toEqual([])
    expect(forge.runner.run).not.toHaveBeenCalled()
  })

  test('an unreadable migration record means nothing is applied yet', async () => {
    forge.recorded.mockRejectedValue(new forge.ForgeSQLAPIError('no __migrations table'))

    await expect(schema.pendingMigrations()).resolves.toEqual(names)
  })

  test('other errors reading the record are not hidden', async () => {
    const outage = new Error('network')
    forge.recorded.mockRejectedValue(outage)

    await expect(schema.pendingMigrations()).rejects.toBe(outage)
  })

  test('starting migrations queues one event for the migrations consumer', async () => {
    await schema.startMigrations()

    expect(forge.pushed).toEqual([{ key: 'schema-migrations', events: { body: {} } }])
  })

  test('running migrations retries a busy database within a minute', async () => {
    vi.useFakeTimers()
    forge.runner.run.mockRejectedValueOnce(new Error('DDL rate')).mockResolvedValueOnce(['v009'])

    const ran = schema.runMigrations()
    await vi.advanceTimersByTimeAsync(5_000)

    await expect(ran).resolves.toEqual(['v009'])
    expect(forge.runner.run).toHaveBeenCalledTimes(2)
  })

  test('after a minute of failures the error goes back to the queue to retry', async () => {
    vi.useFakeTimers()
    const busy = new Error('DDL rate')
    forge.runner.run.mockRejectedValue(busy)

    const ran = schema.runMigrations()
    const outcome = expect(ran).rejects.toBe(busy)
    await vi.advanceTimersByTimeAsync(70_000)

    await outcome
  })
})
