import Resolver from '@forge/resolver'
import { jiraAccessCheck } from '../features/access/jira-access-check'
import { makeSample } from '../features/sample/make-sample'
import { removeSample } from '../features/sample/remove-sample'
import { getSampleSummary } from '../features/sample/sample-summary'
import type { SamplePorts } from '../features/sample/sample-ports'
import { choosePageSpace, readSpaceChoice } from '../features/settings/choose-page-space'
import { listPageSpaces } from '../features/settings/list-page-spaces'
import { checkReadiness } from '../features/setup/check-readiness'
import { summarizeReadiness } from '../features/setup/summarize-readiness'
import { productPortsAsUser } from '../platform/atlassian/product-ports-as-user'
import { forgeSql } from '../platform/db/forge-sql'
import { sampleRecordsIn } from '../platform/db/sample-records'
import { schema } from '../platform/db/schema'
import { settingsIn } from '../platform/db/settings'
import { stepStatesIn } from '../platform/db/step-states'
import { runSlice } from '../platform/steps/run-slice'
import { systemClock } from '../shared/clock'
import { defineRoute, runRoute, type Caller, type Route } from '../shared/pipeline'
import { routeLog } from '../shared/route-log'
import type { Step } from '../shared/step'

const ports = (): SamplePorts => ({
  ...productPortsAsUser(),
  settings: settingsIn(forgeSql),
  sampleRecords: sampleRecordsIn(forgeSql),
  steps: stepStatesIn(forgeSql),
  clock: systemClock,
})

const summarizeStep = (step: Step): Record<string, unknown> => ({ step: step.state })

const callerFrom = (context: { accountId?: unknown }): Caller | undefined =>
  typeof context.accountId === 'string' ? { accountId: context.accountId } : undefined

const resolver = new Resolver()

const serve = <Value, Input>(name: string, route: Route<Value, Input>) => {
  resolver.define(name, async ({ context, payload }) => {
    const envelope = await runRoute(
      route,
      callerFrom(context),
      jiraAccessCheck(productPortsAsUser().jira),
      payload,
    )
    console.info(JSON.stringify(routeLog(name, route, envelope)))
    return envelope
  })
}

serve(
  'getReadiness',
  defineRoute({
    access: 'admin',
    run: (caller) => checkReadiness({ ...productPortsAsUser(), schema }, caller),
    summarize: summarizeReadiness,
  }),
)

serve('getPageSpaces', defineRoute({ access: 'admin', run: () => listPageSpaces(ports()) }))

serve(
  'choosePageSpace',
  defineRoute({
    access: 'admin',
    readInput: readSpaceChoice,
    run: (_caller, choice) => choosePageSpace(ports(), choice),
  }),
)

serve('getSample', defineRoute({ access: 'admin', run: () => getSampleSummary(ports()) }))

serve(
  'makeSample',
  defineRoute({
    access: 'admin',
    run: () => {
      const all = ports()
      return runSlice(all, makeSample(all))
    },
    summarize: summarizeStep,
  }),
)

serve(
  'removeSample',
  defineRoute({
    access: 'admin',
    run: () => {
      const all = ports()
      return runSlice(all, removeSample(all))
    },
    summarize: summarizeStep,
  }),
)

export const handler = resolver.getDefinitions()
