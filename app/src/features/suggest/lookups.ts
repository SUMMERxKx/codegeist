import type { JiraUser } from '../../platform/atlassian/jira/jira-port'
import { countEach } from './count-each'
import { orWhenMissing } from './missing'
import type { SuggestPorts } from './suggest-ports'

export type Lookups = {
  projectLead: (projectKey: string) => Promise<string | null>
  mostActive: (projectKey: string) => Promise<string[]>
  person: (accountId: string) => Promise<JiraUser | undefined>
  assignable: (projectKey: string, accountId: string) => Promise<boolean>
  leaving: (accountId: string) => Promise<boolean>
}

export const mostActiveLimit = 3

const remembered = <Value>(read: (key: string) => Promise<Value>) => {
  const seen = new Map<string, Promise<Value>>()
  return (key: string): Promise<Value> => {
    const known = seen.get(key) ?? read(key)
    seen.set(key, known)
    return known
  }
}

const mostFrequent = (accountIds: string[]): string[] =>
  [...countEach(accountIds).entries()]
    .sort(([, a], [, b]) => b - a)
    .slice(0, mostActiveLimit)
    .map(([accountId]) => accountId)

export const lookupsFor = (
  { jira, handovers }: Pick<SuggestPorts, 'jira' | 'handovers'>,
  leaver: string,
): Lookups => {
  const assignable = remembered((pair) => {
    const [projectKey = '', accountId = ''] = JSON.parse(pair) as string[]
    return orWhenMissing(jira.isAssignable(projectKey, accountId), false)
  })
  return {
    projectLead: remembered((projectKey) => orWhenMissing(jira.getProjectLead(projectKey), null)),
    mostActive: remembered(async (projectKey) =>
      mostFrequent(await orWhenMissing(jira.listRecentAssignees(projectKey, leaver), [])),
    ),
    person: remembered((accountId) =>
      orWhenMissing<JiraUser | undefined>(jira.getUser(accountId), undefined),
    ),
    assignable: (projectKey, accountId) => assignable(JSON.stringify([projectKey, accountId])),
    leaving: remembered((accountId) => handovers.isLeaving(accountId)),
  }
}
