import { getViewer } from '../features/access/get-viewer'
import { applyHandover } from '../features/apply/apply-handover'
import type { ApplyPorts } from '../features/apply/apply-ports'
import { approvePlan } from '../features/apply/approve-plan'
import { checkAgain } from '../features/apply/check-again'
import { checkPlan } from '../features/apply/check-plan'
import { readMarkedRef } from '../features/apply/plan-mark'
import { retryFailed } from '../features/apply/retry-failed'
import { findPeople, readPeopleQuery } from '../features/handover/find-people'
import { getPlan } from '../features/handover/get-plan'
import { readHandoverRef } from '../features/handover/handover-ref'
import { listHandovers } from '../features/handover/list-handovers'
import { listItems, readItemsPage } from '../features/handover/list-items'
import { listSuccessors, readSuccessorsPage } from '../features/handover/list-successors'
import { readLeaverChoice, startHandover } from '../features/handover/start-handover'
import { writeHandoverPage } from '../features/page/write-handover-page'
import { getRequestPanel } from '../features/request/get-request-panel'
import { readRequestRef } from '../features/request/request-ref'
import { makeSample } from '../features/sample/make-sample'
import { removeSample } from '../features/sample/remove-sample'
import { getSampleSummary } from '../features/sample/sample-summary'
import type { SamplePorts } from '../features/sample/sample-ports'
import { chooseAiWrites, readAiWrites, readAiWritesChoice } from '../features/settings/ai-writes'
import { choosePageSpace, readSpaceChoice } from '../features/settings/choose-page-space'
import { listPageSpaces } from '../features/settings/list-page-spaces'
import { includeSampleOnly } from '../features/review/include-sample-only'
import { editItem } from '../features/review/edit-item'
import { readItemEdit } from '../features/review/item-edit'
import { cancelHandover } from '../features/review/cancel-handover'
import { changePreparer, readPreparerChoice } from '../features/review/change-preparer'
import { readSendBack, sendBack } from '../features/review/send-back'
import { readDefaultChoice, setDefaultSuccessor } from '../features/review/set-default-successor'
import { submitPlan } from '../features/review/submit-plan'
import { scanAgain } from '../features/scan/scan-again'
import { scanHandover } from '../features/scan/scan-handover'
import type { ScanPorts } from '../features/scan/scan-ports'
import { suggestHandover } from '../features/suggest/suggest-handover'
import type { SuggestPorts } from '../features/suggest/suggest-ports'
import { checkReadiness } from '../features/setup/check-readiness'
import { databaseGate } from '../features/setup/database-gate'
import { summarizeReadiness } from '../features/setup/summarize-readiness'
import { runSlice } from '../platform/steps/run-slice'
import { summarizeStep } from '../platform/steps/summarize-step'

import type { ReadinessPorts } from '../features/setup/check-readiness'
import {
  defineRoute,
  runRoute,
  type AccessCheck,
  type Envelope,
  type Route,
} from '../shared/pipeline'
import { routeLog } from '../shared/route-log'

export type RoutePorts = SamplePorts & ScanPorts & SuggestPorts & ApplyPorts & ReadinessPorts

// The first says itself how the database is doing, and the second never reads it.
const withoutDatabase = new Set(['getReadiness', 'getViewer'])

export type Handler = (
  accountId: string | undefined,
  check: AccessCheck,
  payload: unknown,
) => Promise<Envelope<unknown>>

export const handlers = (ports: () => RoutePorts): [string, Handler][] => {
  const served: [string, Handler][] = []

  const serve = <Value, Input>(name: string, route: Route<Value, Input>) => {
    served.push([
      name,
      async (accountId, check, payload) => {
        const gate = withoutDatabase.has(name) ? undefined : databaseGate(ports().schema)
        const envelope = await runRoute(route, accountId, check, payload, gate)
        console.info(JSON.stringify(routeLog(name, route, envelope)))
        return envelope
      },
    ])
  }

  serve(
    'getReadiness',
    defineRoute({
      access: 'admin',
      run: (caller) => checkReadiness(ports(), caller),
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

  serve('getAiWrites', defineRoute({ access: 'admin', run: () => readAiWrites(ports().settings) }))

  serve(
    'chooseAiWrites',
    defineRoute({
      access: 'admin',
      readInput: readAiWritesChoice,
      run: (_caller, choice) => chooseAiWrites(ports().settings, choice),
      summarize: ({ allowed }) => ({ allowed }),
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
      access: 'preparer',
      readInput: readPeopleQuery,
      run: (_caller, query) => findPeople(ports(), query),
      summarize: (people) => ({ found: people.length }),
    }),
  )

  serve(
    'startHandover',
    defineRoute({
      access: 'preparer',
      readInput: readLeaverChoice,
      run: (caller, choice) => startHandover(ports(), caller, choice),
      summarize: ({ handoverId, created, requestKey }) => ({
        handoverId,
        created,
        fromRequest: requestKey !== null,
      }),
    }),
  )

  serve(
    'getRequestPanel',
    defineRoute({
      access: 'preparer',
      readInput: readRequestRef,
      run: (caller, ref) => getRequestPanel(ports(), caller, ref),
      summarize: ({ handover }) => ({
        handoverId: handover?.id ?? null,
        status: handover?.status ?? null,
        note: handover?.note ?? null,
      }),
    }),
  )

  serve(
    'getViewer',
    defineRoute({
      access: 'preparer',
      run: getViewer,
    }),
  )

  serve(
    'listHandovers',
    defineRoute({
      access: 'preparer',
      run: (caller) => listHandovers(ports(), caller),
      summarize: ({ handovers }) => ({ listed: handovers.length }),
    }),
  )

  serve(
    'getPlan',
    defineRoute({
      access: 'preparer',
      readInput: readHandoverRef,
      run: (caller, ref) => getPlan(ports(), caller, ref),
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
      access: 'preparer',
      readInput: readItemsPage,
      run: (caller, page) => listItems(ports(), caller, page),
      summarize: ({ items }) => ({ listed: items.length }),
    }),
  )

  serve(
    'listSuccessors',
    defineRoute({
      access: 'preparer',
      readInput: readSuccessorsPage,
      run: (caller, page) => listSuccessors(ports(), caller, page),
      summarize: ({ successors }) => ({ listed: successors.length }),
    }),
  )

  serve(
    'scanHandover',
    defineRoute({
      access: 'preparer',
      readInput: readHandoverRef,
      run: (caller, ref) => scanHandover(ports(), caller, ref),
      summarize: summarizeStep,
    }),
  )

  serve(
    'scanAgain',
    defineRoute({
      access: 'preparer',
      readInput: readHandoverRef,
      run: (caller, ref) => scanAgain(ports(), caller, ref),
      summarize: ({ restarted }) => ({ restarted }),
    }),
  )

  serve(
    'suggestHandover',
    defineRoute({
      access: 'preparer',
      readInput: readHandoverRef,
      run: (caller, ref) => suggestHandover(ports(), caller, ref),
      summarize: summarizeStep,
    }),
  )

  serve(
    'editItem',
    defineRoute({
      access: 'preparer',
      readInput: readItemEdit,
      run: (caller, edit) => editItem(ports(), caller, edit),
      summarize: (answer) => ({ saved: answer.saved }),
    }),
  )

  serve(
    'includeSampleOnly',
    defineRoute({
      access: 'preparer',
      readInput: readHandoverRef,
      run: (caller, ref) => includeSampleOnly(ports(), caller, ref),
      summarize: ({ included, excluded, changed }) => ({ included, excluded, changed }),
    }),
  )

  serve(
    'setDefaultSuccessor',
    defineRoute({
      access: 'preparer',
      readInput: readDefaultChoice,
      run: (caller, choice) => setDefaultSuccessor(ports(), caller, choice),
      summarize: (answer) => ({ saved: answer.saved }),
    }),
  )

  serve(
    'submitPlan',
    defineRoute({
      access: 'preparer',
      readInput: readHandoverRef,
      run: (caller, ref) => submitPlan(ports(), caller, ref),
      summarize: ({ submitted }) => ({ submitted }),
    }),
  )

  serve(
    'sendBack',
    defineRoute({
      access: 'admin',
      readInput: readSendBack,
      run: (caller, ref) => sendBack(ports(), caller, ref),
      summarize: ({ sentBack }) => ({ sentBack }),
    }),
  )

  serve(
    'changePreparer',
    defineRoute({
      access: 'admin',
      readInput: readPreparerChoice,
      run: (caller, choice) => changePreparer(ports(), caller, choice),
      summarize: ({ changed }) => ({ changed }),
    }),
  )

  serve(
    'cancelHandover',
    defineRoute({
      access: 'admin',
      readInput: readHandoverRef,
      run: (caller, ref) => cancelHandover(ports(), caller, ref),
      summarize: ({ cancelled }) => ({ cancelled }),
    }),
  )

  serve(
    'checkPlan',
    defineRoute({
      access: 'admin',
      readInput: readHandoverRef,
      run: (caller, ref) => checkPlan(ports(), caller, ref),
      summarize: summarizeStep,
    }),
  )

  serve(
    'checkAgain',
    defineRoute({
      access: 'admin',
      readInput: readHandoverRef,
      run: (_caller, ref) => checkAgain(ports(), ref),
      summarize: ({ restarted }) => ({ restarted }),
    }),
  )

  serve(
    'approvePlan',
    defineRoute({
      access: 'admin',
      readInput: readMarkedRef,
      run: (caller, ref) => approvePlan(ports(), caller, ref),
      summarize: ({ approved }) => ({ approved }),
    }),
  )

  serve(
    'applyHandover',
    defineRoute({
      access: 'admin',
      readInput: readHandoverRef,
      run: (caller, ref) => applyHandover(ports(), caller, ref),
      summarize: summarizeStep,
    }),
  )

  serve(
    'writeHandoverPage',
    defineRoute({
      access: 'admin',
      readInput: readHandoverRef,
      run: (caller, ref) => writeHandoverPage(ports(), caller, ref),
      summarize: summarizeStep,
    }),
  )

  serve(
    'retryFailed',
    defineRoute({
      access: 'admin',
      readInput: readHandoverRef,
      run: (caller, ref) => retryFailed(ports(), caller, ref),
      summarize: ({ retried }) => ({ retried }),
    }),
  )

  return served
}
