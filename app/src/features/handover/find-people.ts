import type { JiraUser } from '../../platform/atlassian/jira/jira-port'
import { AppError } from '../../shared/errors'
import { isAccountId } from './account-id'
import type { HandoverPorts } from './handover-ports'

export type PeopleQuery = { query: string }

export type Person = Pick<JiraUser, 'accountId' | 'displayName' | 'email' | 'active'>

export const peopleLimit = 20
export const usersSearched = 1000
const shortestQuery = 2
const longestQuery = 128

export const readPeopleQuery = (payload: unknown): PeopleQuery => {
  const query = (payload as { query?: unknown } | null | undefined)?.query
  if (typeof query !== 'string' || query.length > longestQuery) throw new AppError('INVALID_INPUT')
  return { query: query.trim() }
}

const toPerson = ({ accountId, displayName, email, active }: JiraUser): Person => ({
  accountId,
  displayName,
  email,
  active,
})

const looksLikeAccountId = (query: string) =>
  isAccountId(query) && (query.includes(':') || /^[0-9a-f]{24}$/.test(query))

const isPerson = (user: JiraUser) => user.accountType === 'atlassian'

const byAccountId = async ({ jira }: Pick<HandoverPorts, 'jira'>, accountId: string) => {
  try {
    const user = await jira.getUser(accountId)
    return isPerson(user) ? [toPerson(user)] : []
  } catch (error) {
    if (error instanceof AppError && error.code === 'NOT_VISIBLE') return []
    throw error
  }
}

const activeFirst = (a: Person, b: Person) =>
  Number(b.active) - Number(a.active) || a.displayName.localeCompare(b.displayName)

// Jira's people search only returns active people, so the leaver picker reads the full
// user list, which includes deactivated accounts.
export const findPeople = async (
  ports: Pick<HandoverPorts, 'jira'>,
  { query }: PeopleQuery,
): Promise<Person[]> => {
  if (query.length < shortestQuery) return []
  if (looksLikeAccountId(query)) return byAccountId(ports, query)
  const words = query.toLowerCase()
  return (await ports.jira.listUsers(usersSearched))
    .filter(
      (user) =>
        isPerson(user) &&
        (user.displayName.toLowerCase().includes(words) ||
          user.email?.toLowerCase().includes(words) === true),
    )
    .map(toPerson)
    .sort(activeFirst)
    .slice(0, peopleLimit)
}
