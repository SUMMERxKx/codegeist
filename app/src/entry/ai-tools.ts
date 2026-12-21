import { aiContinue } from '../features/ai/ai-continue'
import { checkPerson, readPersonQuestion } from '../features/ai/check-person'
import { aiErrorWords } from '../features/ai/ai-error-words'
import { readAiHandover } from '../features/ai/ai-handover'
import { aiItems, readAiItemsPage } from '../features/ai/ai-items'
import { aiStart, readAiStart } from '../features/ai/ai-start'
import { aiSubmit, readAiSubmit } from '../features/ai/ai-submit'
import { aiUpdateItems, readAiItemsChange } from '../features/ai/ai-update-items'
import { aiWritesGate } from '../features/ai/ai-writes-gate'
import { databaseGate } from '../features/setup/database-gate'
import { whatIInherited } from '../features/ai/inherited'
import { openHandovers } from '../features/ai/open-handovers'
import { readOwnerQuestion, whoOwns } from '../features/ai/who-owns'
import type { LogSource } from '../platform/db/action-log-port'
import type { ErrorCode } from '../shared/errors'
import {
  defineRoute,
  runRoute,
  type AccessCheck,
  type Envelope,
  type Route,
} from '../shared/pipeline'
import { routeLog } from '../shared/route-log'
import type { RoutePorts } from './routes'

export type AiVerb = 'GET' | 'CREATE' | 'UPDATE' | 'TRIGGER'

export type AiToolInfo = { verb: AiVerb; writes: boolean; inputs: readonly string[] }

export const aiToolInfo = {
  'handover-list-open': { verb: 'GET', writes: false, inputs: [] },
  'handover-summary': { verb: 'GET', writes: false, inputs: ['person'] },
  'handover-items': { verb: 'GET', writes: false, inputs: ['handover', 'product', 'after'] },
  'handover-my-inheritance': { verb: 'GET', writes: false, inputs: [] },
  'handover-find-person': { verb: 'GET', writes: false, inputs: ['person'] },
  'handover-start': { verb: 'CREATE', writes: true, inputs: ['leaver', 'reason'] },
  // GET, so Rovo shows no card and the agent calls it until the plan is ready: it only runs
  // Handover's own scan and suggestions. It writes Handover's tables, so the AI switch still gates it.
  'handover-continue': { verb: 'GET', writes: true, inputs: ['handover'] },
  'handover-update-items': {
    verb: 'UPDATE',
    writes: true,
    inputs: ['handover', 'items', 'successor', 'include', 'note', 'reason'],
  },
  'handover-submit': { verb: 'UPDATE', writes: true, inputs: ['handover', 'reason'] },
} as const satisfies Record<string, AiToolInfo>

export type AiToolName = keyof typeof aiToolInfo

export type AiAnswer =
  | { ok: true; value: unknown }
  | { ok: false; code: ErrorCode; message: string; retryAfterSeconds?: number }

export type AiHandler = (
  accountId: string | undefined,
  check: AccessCheck,
  payload: unknown,
) => Promise<AiAnswer>

const aiAnswer = <Value>(envelope: Envelope<Value>): AiAnswer =>
  envelope.ok ? envelope : { ...envelope, message: aiErrorWords[envelope.code] }

const noReason: LogSource = { via: 'ai', reason: null }

export const aiHandlers = (
  portsFor: (source: LogSource) => RoutePorts,
): Record<AiToolName, AiHandler> => {
  const because = (reason: string) => portsFor({ via: 'ai', reason })

  const handle =
    <Value, Input>(name: AiToolName, route: Route<Value, Input>): AiHandler =>
    async (accountId, check, payload) => {
      const { schema, settings } = portsFor(noReason)
      const gate = async () => {
        await databaseGate(schema)()
        if (aiToolInfo[name].writes) await aiWritesGate(settings)()
      }
      const envelope = await runRoute(route, accountId, check, payload, gate)
      console.info(JSON.stringify(routeLog(`ai:${name}`, route, envelope)))
      return aiAnswer(envelope)
    }

  return {
    'handover-list-open': handle(
      'handover-list-open',
      defineRoute({
        access: 'preparer',
        run: (caller) => openHandovers(portsFor(noReason), caller),
      }),
    ),
    'handover-summary': handle(
      'handover-summary',
      defineRoute({
        access: 'preparer',
        readInput: readOwnerQuestion,
        run: (caller, question) => whoOwns(portsFor(noReason), caller, question),
      }),
    ),
    'handover-items': handle(
      'handover-items',
      defineRoute({
        access: 'preparer',
        readInput: readAiItemsPage,
        run: (caller, page) => aiItems(portsFor(noReason), caller, page),
      }),
    ),
    'handover-my-inheritance': handle(
      'handover-my-inheritance',
      defineRoute({
        access: 'anyone',
        run: (person) => whatIInherited(portsFor(noReason), person),
      }),
    ),
    'handover-find-person': handle(
      'handover-find-person',
      defineRoute({
        access: 'preparer',
        readInput: readPersonQuestion,
        run: (_caller, question) => checkPerson(portsFor(noReason), question),
      }),
    ),
    'handover-start': handle(
      'handover-start',
      defineRoute({
        access: 'preparer',
        readInput: readAiStart,
        run: (caller, start) => aiStart(because(start.reason), caller, start),
      }),
    ),
    'handover-continue': handle(
      'handover-continue',
      defineRoute({
        access: 'preparer',
        readInput: readAiHandover,
        run: (caller, ref) => aiContinue(portsFor(noReason), caller, ref),
      }),
    ),
    'handover-update-items': handle(
      'handover-update-items',
      defineRoute({
        access: 'preparer',
        readInput: readAiItemsChange,
        run: (caller, change) => aiUpdateItems(because(change.reason), caller, change),
      }),
    ),
    'handover-submit': handle(
      'handover-submit',
      defineRoute({
        access: 'preparer',
        readInput: readAiSubmit,
        run: (caller, submit) => aiSubmit(because(submit.reason), caller, submit),
      }),
    ),
  }
}
