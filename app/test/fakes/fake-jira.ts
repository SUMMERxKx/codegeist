import { jiraAdapter } from '../../src/platform/atlassian/jira/jira-adapter'
import type {
  GlobalPermission,
  JiraPort,
  JiraUser,
} from '../../src/platform/atlassian/jira/jira-port'
import { failureQueue, type FailureQueue } from './failures'
import { recordedHttp, type Recordings } from './recorded-http'

export type JiraState = {
  globalPermissions: GlobalPermission[]
  users: JiraUser[]
}

export type FakeJira = JiraPort &
  FailureQueue<keyof JiraPort> & {
    state: JiraState
  }

export const fakeJira = (initial: JiraState): FakeJira => {
  const state = structuredClone(initial)
  const failures = failureQueue<keyof JiraPort>()
  return {
    failNext: failures.failNext,
    state,
    hasGlobalPermission: (permission) =>
      failures.answer('hasGlobalPermission', () => state.globalPermissions.includes(permission)),
    listUsers: (max) =>
      failures.answer('listUsers', () => state.users.slice(0, max).map((user) => ({ ...user }))),
  }
}

export const jiraStateFrom = async (recordings: Recordings): Promise<JiraState> => {
  const jira = jiraAdapter(recordedHttp(recordings))
  return {
    globalPermissions: (await jira.hasGlobalPermission('ADMINISTER')) ? ['ADMINISTER'] : [],
    users: await jira.listUsers(1000),
  }
}
