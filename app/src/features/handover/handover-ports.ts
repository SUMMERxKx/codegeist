import type { JiraPort } from '../../platform/atlassian/jira/jira-port'
import type { HandoversPort } from '../../platform/db/handovers-port'
import type { ItemsPort } from '../../platform/db/items-port'
import type { StepStatesPort } from '../../platform/db/step-states-port'

export type HandoverPorts = {
  jira: JiraPort
  handovers: HandoversPort
  items: ItemsPort
  steps: StepStatesPort
}
