import Resolver from '@forge/resolver'
import { jiraAccessCheck } from '../features/access/jira-access-check'
import { prepareHandoversKey } from '../platform/atlassian/app-permission'
import { productPortsAsUser } from '../platform/atlassian/product-ports-as-user'
import { routePorts } from './route-ports'
import { handlers } from './routes'

const accountIdFrom = (context: { accountId?: unknown }): string | undefined =>
  typeof context.accountId === 'string' ? context.accountId : undefined

const resolver = new Resolver()

for (const [name, handle] of handlers(() => routePorts({ via: 'screen' }))) {
  resolver.define(name, ({ context, payload }) =>
    handle(
      accountIdFrom(context),
      jiraAccessCheck(productPortsAsUser().jira, prepareHandoversKey()),
      payload,
    ),
  )
}

export const handler = resolver.getDefinitions()
