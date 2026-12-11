import Resolver from '@forge/resolver'
import { jiraAccessCheck } from '../features/access/jira-access-check'
import { findPeople, readPeopleQuery } from '../features/handover/find-people'
import { getPlan } from '../features/handover/get-plan'
import { readHandoverRef } from '../features/handover/handover-ref'
import { listHandovers } from '../features/handover/list-handovers'
import { listItems, readItemsPage } from '../features/handover/list-items'
import { readLeaverChoice, startHandover } from '../features/handover/start-handover'
import { makeSample } from '../features/sample/make-sample'
import { removeSample } from '../features/sample/remove-sample'
import { getSampleSummary } from '../features/sample/sample-summary'
import type { SamplePorts } from '../features/sample/sample-ports'
import { choosePageSpace, readSpaceChoice } from '../features/settings/choose-page-space'
import { listPageSpaces } from '../features/settings/list-page-spaces'
import { scanAgain } from '../features/scan/scan-again'
import { scanHandover } from '../features/scan/scan-handover'
import type { ScanPorts } from '../features/scan/scan-ports'
import { suggestHandover } from '../features/suggest/suggest-handover'
import type { SuggestPorts } from '../features/suggest/suggest-ports'
import { checkReadiness } from '../features/setup/check-readiness'
import { summarizeReadiness } from '../features/setup/summarize-readiness'
import { productPortsAsUser } from '../platform/atlassian/product-ports-as-user'
import { forgeSql } from '../platform/db/forge-sql'
import { handoversIn } from '../platform/db/handovers'
import { itemsIn } from '../platform/db/items'
import { sampleRecordsIn } from '../platform/db/sample-records'
import { schema } from '../platform/db/schema'
import { settingsIn } from '../platform/db/settings'
import { stepStatesIn } from '../platform/db/step-states'
import { suggestionsIn } from '../platform/db/suggestions'
import { runSlice } from '../platform/steps/run-slice'
import { systemClock } from '../shared/clock'
import { defineRoute, runRoute, type Caller, type Route } from '../shared/pipeline'
import { routeLog } from '../shared/route-log'
import type { Step } from '../shared/step'

const ports = (): SamplePorts & ScanPorts & SuggestPorts => ({
  ...productPortsAsUser(),
  settings: settingsIn(forgeSql),
  sampleRecords: sampleRecordsIn(forgeSql),
  handovers: handoversIn(forgeSql),
  items: itemsIn(forgeSql),
  steps: stepStatesIn(forgeSql),
  suggestions: suggestionsIn(forgeSql),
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

serve(
  'findPeople',
  defineRoute({
    access: 'admin',
    readInput: readPeopleQuery,
    run: (_caller, query) => findPeople(ports(), query),
    summarize: (people) => ({ found: people.length }),
  }),
)

serve(
  'startHandover',
  defineRoute({
    access: 'admin',
    readInput: readLeaverChoice,
    run: (caller, choice) => startHandover(ports(), caller, choice),
    summarize: ({ handoverId, created }) => ({ handoverId, created }),
  }),
)

serve(
  'listHandovers',
  defineRoute({
    access: 'admin',
    run: () => listHandovers(ports()),
    summarize: (handovers) => ({ listed: handovers.length }),
  }),
)

serve(
  'getPlan',
  defineRoute({
    access: 'admin',
    readInput: readHandoverRef,
    run: (_caller, ref) => getPlan(ports(), ref),
    summarize: ({ handover, scan, suggest }) => ({
      handoverId: handover.id,
      searched: scan.searched,
      suggested: suggest.finished,
      teams: suggest.team,
      notSearched: scan.notSearched.map(({ collector, reason }) => `${collector} ${reason}`),
    }),
  }),
)

serve(
  'listItems',
  defineRoute({
    access: 'admin',
    readInput: readItemsPage,
    run: (_caller, page) => listItems(ports(), page),
    summarize: ({ items }) => ({ listed: items.length }),
  }),
)

serve(
  'scanHandover',
  defineRoute({
    access: 'admin',
    readInput: readHandoverRef,
    run: (_caller, ref) => scanHandover(ports(), ref),
    summarize: summarizeStep,
  }),
)

serve(
  'scanAgain',
  defineRoute({
    access: 'admin',
    readInput: readHandoverRef,
    run: (_caller, ref) => scanAgain(ports(), ref),
    summarize: ({ restarted }) => ({ restarted }),
  }),
)

serve(
  'suggestHandover',
  defineRoute({
    access: 'admin',
    readInput: readHandoverRef,
    run: (_caller, ref) => suggestHandover(ports(), ref),
    summarize: summarizeStep,
  }),
)

export const handler = resolver.getDefinitions()
