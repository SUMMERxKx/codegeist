import type { SettingsPort } from '../../platform/db/settings-port'
import { AppError } from '../../shared/errors'

export type AiWrites = { allowed: boolean }

export const readAiWrites = async (settings: Pick<SettingsPort, 'read'>): Promise<AiWrites> => ({
  allowed: (await settings.read('setting:ai-writes')) === true,
})

export const readAiWritesChoice = (payload: unknown): AiWrites => {
  const allowed = (payload as { allowed?: unknown } | null | undefined)?.allowed
  if (allowed !== 'true' && allowed !== 'false') throw new AppError('INVALID_INPUT')
  return { allowed: allowed === 'true' }
}

export const chooseAiWrites = async (
  settings: Pick<SettingsPort, 'write'>,
  choice: AiWrites,
): Promise<AiWrites> => {
  await settings.write('setting:ai-writes', choice.allowed)
  return choice
}
