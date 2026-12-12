import { AppError } from '../../shared/errors'
import type { Caller } from '../../shared/pipeline'
import { isRequestKey } from '../request/request-ref'
import { isAccountId } from './account-id'
import type { HandoverPorts } from './handover-ports'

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
  ports: Pick<HandoverPorts, 'jira' | 'jsm' | 'handovers'>,
  caller: Caller,
  { leaverAccountId, requestKey }: LeaverChoice,
): Promise<StartAnswer> => {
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
