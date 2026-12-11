import Resolver from '@forge/resolver'
import { jiraAccessCheck } from '../features/access/jira-access-check'
import { checkReadiness } from '../features/setup/check-readiness'
import { summarizeReadiness } from '../features/setup/summarize-readiness'
import { productPortsAsUser } from '../platform/atlassian/product-ports-as-user'
import { schema } from '../platform/db/schema'
import { defineRoute, runRoute, type Caller } from '../shared/pipeline'
import { routeLog } from '../shared/route-log'

const routes = {
  getReadiness: defineRoute({
    access: 'admin',
    run: (caller) => checkReadiness({ ...productPortsAsUser(), schema }, caller),
    summarize: summarizeReadiness,
  }),
}

const callerFrom = (context: { accountId?: unknown }): Caller | undefined =>
  typeof context.accountId === 'string' ? { accountId: context.accountId } : undefined

const resolver = new Resolver()
for (const [name, route] of Object.entries(routes)) {
  resolver.define(name, async ({ context }) => {
    const envelope = await runRoute(
      route,
      callerFrom(context),
      jiraAccessCheck(productPortsAsUser().jira),
    )
    console.info(JSON.stringify(routeLog(name, route, envelope)))
    return envelope
  })
}

export const handler = resolver.getDefinitions()
