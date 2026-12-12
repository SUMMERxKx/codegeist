import type { SettingsPort } from '../../platform/db/settings-port'
import { AppError } from '../../shared/errors'
import type { Gate } from '../../shared/pipeline'
import { readAiWrites } from '../settings/ai-writes'

export const aiWritesGate =
  (settings: Pick<SettingsPort, 'read'>): Gate =>
  async () => {
    if (!(await readAiWrites(settings)).allowed) throw new AppError('AI_WRITES_OFF')
  }
