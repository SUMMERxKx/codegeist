import type { ProductPorts } from '../../platform/atlassian/product-ports'
import type { HandoversPort } from '../../platform/db/handovers-port'
import type { ItemsPort } from '../../platform/db/items-port'
import type { StepStatesPort } from '../../platform/db/step-states-port'
import type { SuggestionsPort } from '../../platform/db/suggestions-port'
import type { Clock } from '../../shared/clock'

export type SuggestPorts = Pick<ProductPorts, 'jira' | 'confluence' | 'graph'> & {
  handovers: HandoversPort
  items: ItemsPort
  suggestions: SuggestionsPort
  steps: StepStatesPort
  clock: Clock
}
