import type { ConfluencePort } from '../../platform/atlassian/confluence/confluence-port'
import type { JiraPort } from '../../platform/atlassian/jira/jira-port'
import type { JsmPort } from '../../platform/atlassian/jsm/jsm-port'
import type { ActionLogPort } from '../../platform/db/action-log-port'
import type { HandoversPort } from '../../platform/db/handovers-port'
import type { ItemsPort } from '../../platform/db/items-port'
import type { SampleRecordsPort } from '../../platform/db/sample-records-port'
import type { SettingsPort } from '../../platform/db/settings-port'
import type { StepStatesPort } from '../../platform/db/step-states-port'
import type { SuggestionsPort } from '../../platform/db/suggestions-port'

export type HandoverPorts = {
  confluence: ConfluencePort
  sampleRecords: SampleRecordsPort
  jira: JiraPort
  jsm: JsmPort
  handovers: HandoversPort
  items: ItemsPort
  steps: StepStatesPort
  suggestions: SuggestionsPort
  actionLog: ActionLogPort
  settings: SettingsPort
}
