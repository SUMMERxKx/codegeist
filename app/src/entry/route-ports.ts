import { productPortsAsUser } from '../platform/atlassian/product-ports-as-user'
import { actionLogIn } from '../platform/db/action-log'
import type { LogSource } from '../platform/db/action-log-port'
import { forgeSql } from '../platform/db/forge-sql'
import { handoversIn } from '../platform/db/handovers'
import { itemsIn } from '../platform/db/items'
import { sampleRecordsIn } from '../platform/db/sample-records'
import { schema } from '../platform/db/schema'
import { settingsIn } from '../platform/db/settings'
import { stepStatesIn } from '../platform/db/step-states'
import { suggestionsIn } from '../platform/db/suggestions'
import { systemClock } from '../shared/clock'
import type { RoutePorts } from './routes'

export const routePorts = (source: LogSource): RoutePorts => ({
  ...productPortsAsUser(),
  schema,
  actionLog: actionLogIn(forgeSql, source),
  settings: settingsIn(forgeSql),
  sampleRecords: sampleRecordsIn(forgeSql),
  handovers: handoversIn(forgeSql),
  items: itemsIn(forgeSql),
  steps: stepStatesIn(forgeSql),
  suggestions: suggestionsIn(forgeSql),
  clock: systemClock,
})
