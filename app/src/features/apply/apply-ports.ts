import type { HandoversPort } from '../../platform/db/handovers-port'
import type { ActionLogPort } from '../../platform/db/action-log-port'
import type { ItemsPort } from '../../platform/db/items-port'
import type { StepStatesPort } from '../../platform/db/step-states-port'
import type { Clock } from '../../shared/clock'
import type { CollectorPorts } from '../item-types/collector'

export type ApplyPorts = CollectorPorts & {
  handovers: HandoversPort
  items: ItemsPort
  actionLog: ActionLogPort
  steps: StepStatesPort
  clock: Clock
}
