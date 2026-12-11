import { AppError } from '../../shared/errors'
import type { Caller } from '../../shared/pipeline'
import { isAccountId } from './account-id'
import type { HandoverPorts } from './handover-ports'

export type LeaverChoice = { leaverAccountId: string }

export type StartAnswer = { handoverId: string; number: number; created: boolean }

export const readLeaverChoice = (payload: unknown): LeaverChoice => {
  const leaverAccountId = (payload as { leaverAccountId?: unknown } | null | undefined)
    ?.leaverAccountId
  if (!isAccountId(leaverAccountId)) throw new AppError('INVALID_INPUT')
  return { leaverAccountId }
}

export const startHandover = async (
  ports: Pick<HandoverPorts, 'jira' | 'handovers'>,
  caller: Caller,
  { leaverAccountId }: LeaverChoice,
): Promise<StartAnswer> => {
  const leaver = await ports.jira.getUser(leaverAccountId)
  if (leaver.accountType !== 'atlassian') throw new AppError('INVALID_INPUT')
  const { handover, created } = await ports.handovers.start({
    leaverAccountId,
    leaverName: leaver.displayName,
    startedBy: caller.accountId,
    source: 'admin_page',
  })
  return { handoverId: handover.id, number: handover.number, created }
}
