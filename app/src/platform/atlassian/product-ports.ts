import type { ConfluencePort } from './confluence/confluence-port'
import type { GraphPort } from './graph/graph-port'
import type { JiraPort } from './jira/jira-port'
import type { JsmPort } from './jsm/jsm-port'

export type ProductPorts = {
  jira: JiraPort
  jsm: JsmPort
  confluence: ConfluencePort
  graph: GraphPort
}
