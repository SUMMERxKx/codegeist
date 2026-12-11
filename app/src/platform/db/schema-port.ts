export type SchemaPort = {
  pendingMigrations: () => Promise<string[]>
  startMigrations: () => Promise<void>
}
