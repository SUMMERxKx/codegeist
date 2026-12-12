import type { ConfluencePort } from '../../platform/atlassian/confluence/confluence-port'
import type { JiraPort } from '../../platform/atlassian/jira/jira-port'
import type { JsmPort } from '../../platform/atlassian/jsm/jsm-port'
import type { ActionLogPort } from '../../platform/db/action-log-port'
import type { HandoversPort } from '../../platform/db/handovers-port'
import type { ItemsPort } from '../../platform/db/items-port'
import type { SettingsPort } from '../../platform/db/settings-port'
import type { StepStatesPort } from '../../platform/db/step-states-port'
import type { Clock } from '../../shared/clock'

export type PagePorts = {
  confluence: ConfluencePort
  jira: JiraPort
  jsm: JsmPort
  handovers: HandoversPort
  items: ItemsPort
  actionLog: ActionLogPort
  settings: SettingsPort
  steps: StepStatesPort
  clock: Clock
}
