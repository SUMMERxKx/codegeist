import type { SchemaPort } from '../../src/platform/db/schema-port'

export type FakeSchema = SchemaPort & { starts: number }

export const fakeSchema = (pending: string[] = []): FakeSchema => {
  const schema: FakeSchema = {
    starts: 0,
    pendingMigrations: () => Promise.resolve([...pending]),
    startMigrations: () => {
      schema.starts += 1
      return Promise.resolve()
    },
  }
  return schema
}
