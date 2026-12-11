import { schema } from '../platform/db/schema'

export const enqueueMigrations = async (): Promise<void> => {
  await schema.startMigrations()
}

export const migrate = async (): Promise<void> => {
  const ran = await schema.runMigrations()
  console.info('migrations ran', ran)
}
