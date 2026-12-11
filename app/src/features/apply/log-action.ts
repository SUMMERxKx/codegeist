import type { LogAction } from '../../platform/db/action-log-port'
import type { ApplyPorts } from './apply-ports'

export const logAction = (
  { actionLog }: Pick<ApplyPorts, 'actionLog'>,
  handoverId: string,
  actor: string,
  action: LogAction,
  to: string | null = null,
) =>
  actionLog.add({
    handoverId,
    itemId: null,
    actor,
    action,
    result: 'ok',
    from: null,
    to,
    detail: null,
  })
