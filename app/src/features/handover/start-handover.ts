import { AppError } from '../../shared/errors'
import type { Caller } from '../../shared/pipeline'
import { logAction } from '../apply/log-action'
import { isRequestKey } from '../request/request-ref'
import { isAccountId } from './account-id'
import type { HandoverPorts } from './handover-ports'
import { mayWorkOn } from './may-work-on'

export type LeaverChoice = { leaverAccountId: string; requestKey: string | null }

export type StartAnswer = {
  handoverId: string
  number: number
  created: boolean
  requestKey: string | null
}

export const readLeaverChoice = (payload: unknown): LeaverChoice => {
  const { leaverAccountId, requestKey } =
    (payload as { leaverAccountId?: unknown; requestKey?: unknown } | null | undefined) ?? {}
  if (!isAccountId(leaverAccountId)) throw new AppError('INVALID_INPUT')
  if (requestKey !== undefined && !isRequestKey(requestKey)) throw new AppError('INVALID_INPUT')
  return { leaverAccountId, requestKey: requestKey ?? null }
}

export const startHandover = async (
  ports: Pick<HandoverPorts, 'jira' | 'jsm' | 'handovers' | 'actionLog'>,
  caller: Caller,
  { leaverAccountId, requestKey }: LeaverChoice,
): Promise<StartAnswer> => {
  if (caller.role === 'preparer' && leaverAccountId === caller.accountId) {
    throw new AppError('OWN_HANDOVER')
  }
  const leaver = await ports.jira.getUser(leaverAccountId)
  if (leaver.accountType !== 'atlassian') throw new AppError('INVALID_INPUT')
  if (requestKey !== null) await ports.jsm.readRequest(requestKey)
  const { handover, created } = await ports.handovers.start({
    leaverAccountId,
    leaverName: leaver.displayName,
    startedBy: caller.accountId,
    source: requestKey === null ? 'admin_page' : 'request_panel',
    requestKey,
  })
  if (!mayWorkOn(caller, handover)) throw new AppError('OTHER_PREPARER')
  if (created) await logAction(ports, handover.id, caller.accountId, 'start', leaverAccountId)
  const linked =
    requestKey !== null &&
    handover.requestKey === null &&
    (await ports.handovers.linkRequest(handover.id, requestKey))
  return {
    handoverId: handover.id,
    number: handover.number,
    created,
    requestKey: linked ? requestKey : handover.requestKey,
  }
}
