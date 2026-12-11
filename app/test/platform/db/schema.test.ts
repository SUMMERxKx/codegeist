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
    list: vi.fn(),
    run: vi.fn(),
  }
  const pushed: { key: string; events: unknown }[] = []
  class Queue {
    constructor(private readonly params: { key: string }) {}
    push(events: unknown) {
      pushed.push({ key: this.params.key, events })
      return Promise.resolve({ jobId: 'job-1' })
    }
  }
  return { ForgeSQLAPIError, runner, pushed, Queue }
})

vi.mock('@forge/sql', () => ({
  migrationRunner: forge.runner,
  ForgeSQLAPIError: forge.ForgeSQLAPIError,
}))
vi.mock('@forge/events', () => ({ Queue: forge.Queue }))

const { schema } = await import('../../../src/platform/db/schema')

const names = migrations.map(({ name }) => name)
const appliedRows = (count: number) =>
  names.slice(0, count).map((name, index) => ({ id: index + 1, name, migratedAt: new Date() }))

beforeEach(() => {
  forge.runner.list.mockReset()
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
    forge.runner.list.mockResolvedValue(appliedRows(7))

    await expect(schema.pendingMigrations()).resolves.toEqual(names.slice(7))
  })

  test('an unreadable migration record means nothing is applied yet', async () => {
    forge.runner.list.mockRejectedValue(new forge.ForgeSQLAPIError('no __migrations table'))

    await expect(schema.pendingMigrations()).resolves.toEqual(names)
  })

  test('other errors reading the record are not hidden', async () => {
    const outage = new Error('network')
    forge.runner.list.mockRejectedValue(outage)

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
