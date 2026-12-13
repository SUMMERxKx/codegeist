import type { Person } from '../handover/find-people'
import type { PeopleLabels } from '../handover/people-labels'

// People are named, never given by account id: the AI passes on what it is shown, and an
// account id on Rovo's confirmation card tells the person nothing.
export type PersonOut = { name: string; email: string | null }

export const personOut = ({ displayName, email }: Person): PersonOut => ({
  name: displayName,
  email,
})

export const labelled = (people: PeopleLabels, accountId: string): PersonOut => ({
  name: people[accountId]?.name ?? '',
  email: people[accountId]?.email ?? null,
})

export const labelledOrNone = (people: PeopleLabels, accountId: string | null): PersonOut | null =>
  accountId === null ? null : labelled(people, accountId)
