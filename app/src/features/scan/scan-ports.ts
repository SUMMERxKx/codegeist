import type { HandoversPort } from '../../platform/db/handovers-port'
import type { ItemsPort } from '../../platform/db/items-port'
import type { StepStatesPort } from '../../platform/db/step-states-port'
import type { Clock } from '../../shared/clock'
import type { CollectorPorts } from '../item-types/collector'

export type ScanPorts = CollectorPorts & {
  handovers: HandoversPort
  items: ItemsPort
  steps: StepStatesPort
  clock: Clock
}
