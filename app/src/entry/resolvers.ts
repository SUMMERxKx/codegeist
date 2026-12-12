import Resolver from '@forge/resolver'
import { jiraAccessCheck } from '../features/access/jira-access-check'
import { prepareHandoversKey } from '../platform/atlassian/app-permission'
import { productPortsAsUser } from '../platform/atlassian/product-ports-as-user'
import { actionLogIn } from '../platform/db/action-log'
import { forgeSql } from '../platform/db/forge-sql'
import { handoversIn } from '../platform/db/handovers'
import { itemsIn } from '../platform/db/items'
import { sampleRecordsIn } from '../platform/db/sample-records'
import { schema } from '../platform/db/schema'
import { settingsIn } from '../platform/db/settings'
import { stepStatesIn } from '../platform/db/step-states'
import { suggestionsIn } from '../platform/db/suggestions'
import { systemClock } from '../shared/clock'
import { handlers, type RoutePorts } from './routes'

const ports = (): RoutePorts => ({
  ...productPortsAsUser(),
  schema,
  actionLog: actionLogIn(forgeSql),
  settings: settingsIn(forgeSql),
  sampleRecords: sampleRecordsIn(forgeSql),
  handovers: handoversIn(forgeSql),
  items: itemsIn(forgeSql),
  steps: stepStatesIn(forgeSql),
  suggestions: suggestionsIn(forgeSql),
  clock: systemClock,
})

const accountIdFrom = (context: { accountId?: unknown }): string | undefined =>
  typeof context.accountId === 'string' ? context.accountId : undefined

const resolver = new Resolver()

for (const [name, handle] of handlers(ports)) {
  resolver.define(name, ({ context, payload }) =>
    handle(
      accountIdFrom(context),
      jiraAccessCheck(productPortsAsUser().jira, prepareHandoversKey()),
      payload,
    ),
  )
}

export const handler = resolver.getDefinitions()
