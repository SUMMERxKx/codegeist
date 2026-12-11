import Resolver from '@forge/resolver'
import { jiraAccessCheck } from '../features/access/jira-access-check'
import { checkReadiness } from '../features/setup/check-readiness'
import { productPortsAsUser } from '../platform/atlassian/product-ports-as-user'
import { schema } from '../platform/db/schema'
import { runRoute, type Caller, type Route } from '../shared/pipeline'

const routes = {
  getReadiness: {
    access: 'admin',
    run: (caller) => checkReadiness({ ...productPortsAsUser(), schema }, caller),
  },
} satisfies Record<string, Route<unknown>>

const callerFrom = (context: { accountId?: unknown }): Caller | undefined =>
  typeof context.accountId === 'string' ? { accountId: context.accountId } : undefined

const resolver = new Resolver()
for (const [name, route] of Object.entries(routes)) {
  resolver.define(name, ({ context }) =>
    runRoute(route, callerFrom(context), jiraAccessCheck(productPortsAsUser().jira)),
  )
}

export const handler = resolver.getDefinitions()
