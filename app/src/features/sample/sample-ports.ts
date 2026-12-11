import type { ConfluencePort } from '../../platform/atlassian/confluence/confluence-port'
import type { JiraPort } from '../../platform/atlassian/jira/jira-port'
import type { JsmPort } from '../../platform/atlassian/jsm/jsm-port'
import type { SampleRecordsPort } from '../../platform/db/sample-records-port'
import type { SettingsPort } from '../../platform/db/settings-port'
import type { StepStatesPort } from '../../platform/db/step-states-port'
import type { Clock } from '../../shared/clock'

export type SamplePorts = {
  jira: JiraPort
  jsm: JsmPort
  confluence: ConfluencePort
  settings: SettingsPort
  sampleRecords: SampleRecordsPort
  steps: StepStatesPort
  clock: Clock
}
