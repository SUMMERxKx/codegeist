import type { JiraPort } from '../../platform/atlassian/jira/jira-port'
import type { AccessCheck } from '../../shared/pipeline'

export const jiraAccessCheck = (jira: JiraPort): AccessCheck => ({
  isJiraAdmin: () => jira.hasGlobalPermission('ADMINISTER'),
})
