import type { SuccessorCount } from '../../platform/db/items-port'
import { AppError } from '../../shared/errors'
import type { Caller } from '../../shared/pipeline'
import { isAccountId } from './account-id'
import { handoverFor } from './handover-for'
import type { HandoverPorts } from './handover-ports'
import { readHandoverRef, type HandoverRef } from './handover-ref'
import { labelPeople, type PeopleLabels } from './people-labels'

export type SuccessorsPage = HandoverRef & { after: SuccessorCount }

export type SuccessorsAnswer = { successors: SuccessorCount[]; people: PeopleLabels }

export const readSuccessorsPage = (payload: unknown): SuccessorsPage => {
  const { afterCount, afterAccountId } = (payload ?? {}) as Record<string, unknown>
  if (
    typeof afterCount !== 'string' ||
    !/^\d{1,9}$/.test(afterCount) ||
    !isAccountId(afterAccountId)
  ) {
    throw new AppError('INVALID_INPUT')
  }
  return {
    ...readHandoverRef(payload),
    after: { accountId: afterAccountId, count: Number(afterCount) },
  }
}

export const listSuccessors = async (
  ports: Pick<HandoverPorts, 'jira' | 'handovers' | 'items'>,
  caller: Caller,
  { handoverId, after }: SuccessorsPage,
): Promise<SuccessorsAnswer> => {
  await handoverFor(ports.handovers, caller, handoverId)
  const successors = await ports.items.successors(handoverId, caller.role, after)
  return {
    successors,
    people: await labelPeople(
      ports.jira,
      successors.map(({ accountId }) => accountId),
    ),
  }
}
