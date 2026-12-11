import type { Refusal, StoredItem } from '../../platform/db/items-port'
import { itemProject } from './item-project'
import type { Lookups } from './lookups'
import { orWhenMissing } from './missing'
import type { SuggestPorts } from './suggest-ports'

export type { Refusal }

export type SuccessorChecks = {
  ports: Pick<SuggestPorts, 'jira'>
  lookups: Lookups
  leaver: string
}

const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

// Jira refuses to give someone a filter when they already own another one with that name.
const ownsFilterNamed = async (
  { jira }: SuccessorChecks['ports'],
  owner: string,
  { refId, title }: StoredItem,
) =>
  (await orWhenMissing(jira.findFilters(title, owner), [])).some(
    (filter) => filter.id !== refId && sameName(filter.name, title),
  )

export const personRefusal = async (
  { lookups, leaver }: Pick<SuccessorChecks, 'lookups' | 'leaver'>,
  accountId: string,
): Promise<Refusal | null> => {
  if (accountId === leaver) return 'leaver'
  const person = await lookups.person(accountId)
  if (person === undefined) return 'unknown'
  if (person.accountType !== 'atlassian') return 'not_a_person'
  if (!person.active) return 'inactive'
  if (await lookups.leaving(accountId)) return 'leaving'
  return null
}

export const refusalFor = async (
  checks: SuccessorChecks,
  item: StoredItem,
  accountId: string,
): Promise<Refusal | null> => {
  const { ports, lookups } = checks
  const refused = await personRefusal(checks, accountId)
  if (refused !== null) return refused
  const projectKey = itemProject(item)
  if (projectKey !== null && !(await lookups.assignable(projectKey, accountId))) {
    return 'not_assignable'
  }
  if (item.itemType === 'filter' && (await ownsFilterNamed(ports, accountId, item))) {
    return 'owns_filter_named_alike'
  }
  return null
}
