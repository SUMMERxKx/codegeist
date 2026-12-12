import type { Person } from '../handover/find-people'
import type { PeopleLabels } from '../handover/people-labels'

export type PersonOut = { accountId: string; name: string; email: string | null }

export const personOut = ({ accountId, displayName, email }: Person): PersonOut => ({
  accountId,
  name: displayName,
  email,
})

export const labelled = (people: PeopleLabels, accountId: string): PersonOut => ({
  accountId,
  name: people[accountId]?.name ?? '',
  email: people[accountId]?.email ?? null,
})

export const labelledOrNone = (people: PeopleLabels, accountId: string | null): PersonOut | null =>
  accountId === null ? null : labelled(people, accountId)
