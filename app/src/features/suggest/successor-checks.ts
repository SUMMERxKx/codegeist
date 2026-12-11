import type { StoredItem } from '../../platform/db/items-port'
import { itemProject } from './item-project'
import type { Lookups } from './lookups'
import { orWhenMissing } from './missing'
import type { SuggestPorts } from './suggest-ports'

export type Refusal =
  | 'leaver'
  | 'unknown'
  | 'not_a_person'
  | 'inactive'
  | 'leaving'
  | 'not_assignable'
  | 'owns_filter_named_alike'

export type SuccessorChecks = {
  ports: Pick<SuggestPorts, 'jira'>
  lookups: Lookups
  leaver: string
}

const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

// Jira refuses to give someone a filter when they already own one with that name.
const ownsFilterNamed = async ({ jira }: SuccessorChecks['ports'], owner: string, name: string) =>
  (await orWhenMissing(jira.findFilters(name, owner), [])).some((filter) =>
    sameName(filter.name, name),
  )

export const refusalFor = async (
  { ports, lookups, leaver }: SuccessorChecks,
  item: StoredItem,
  accountId: string,
): Promise<Refusal | null> => {
  if (accountId === leaver) return 'leaver'
  const person = await lookups.person(accountId)
  if (person === undefined) return 'unknown'
  if (person.accountType !== 'atlassian') return 'not_a_person'
  if (!person.active) return 'inactive'
  if (await lookups.leaving(accountId)) return 'leaving'
  const projectKey = itemProject(item)
  if (projectKey !== null && !(await lookups.assignable(projectKey, accountId))) {
    return 'not_assignable'
  }
  if (item.itemType === 'filter' && (await ownsFilterNamed(ports, accountId, item.title))) {
    return 'owns_filter_named_alike'
  }
  return null
}
