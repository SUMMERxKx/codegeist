import type { SchemaPort } from '../../platform/db/schema-port'
import { AppError } from '../../shared/errors'
import type { Gate } from '../../shared/pipeline'

// Forge installs a minor version on every site by itself and sends no event for it, so the first
// call on a new version is what starts its migrations.
export const databaseGate =
  (schema: SchemaPort): Gate =>
  async () => {
    if ((await schema.pendingMigrations()).length === 0) return
    await schema.startMigrations()
    throw new AppError('SCHEMA_NOT_READY')
  }
