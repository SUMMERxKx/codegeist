import type { JiraPort, JiraUser } from '../../platform/atlassian/jira/jira-port'
import { orWhenMissing } from '../suggest/missing'

export type PersonLabel = { name: string; email: string | null }

export type PeopleLabels = Record<string, PersonLabel>

// Two people can share a display name, so every name shown next to a choice carries the email,
// or the account id when Jira hides the email.
export const labelPeople = async (
  jira: Pick<JiraPort, 'getUser'>,
  accountIds: (string | null)[],
): Promise<PeopleLabels> => {
  const wanted = [...new Set(accountIds.filter((id): id is string => id !== null))]
  const users = await Promise.all(
    wanted.map((accountId) =>
      orWhenMissing<JiraUser | undefined>(jira.getUser(accountId), undefined),
    ),
  )
  return Object.fromEntries(
    wanted.map((accountId, index) => {
      const user = users[index]
      return [accountId, { name: user?.displayName ?? '', email: user?.email ?? null }]
    }),
  )
}
