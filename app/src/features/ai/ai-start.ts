import type { Caller } from '../../shared/pipeline'
import type { HandoverPorts } from '../handover/handover-ports'
import { startHandover } from '../handover/start-handover'
import { aiLabel } from './ai-handover'
import { longestName, readReason, readText } from './ai-input'
import { findPerson } from './find-person'
import { personOut, type PersonOut } from './person-out'

export type AiStart = { leaver: string; reason: string }

export type AiStartAnswer =
  | { started: false; found: 'none'; asked: string }
  | { started: false; found: 'several'; people: PersonOut[] }
  | {
      started: boolean
      found: 'one'
      leaver: PersonOut
      handover: string
      next: string
    }

export const readAiStart = (payload: unknown): AiStart => ({
  leaver: readText(payload, 'leaver', longestName),
  reason: readReason(payload),
})

export const continueNext =
  'Run handover-continue for this handover when the person asks to carry on, until the scan and suggestions are finished.'

export const aiStart = async (
  ports: Pick<HandoverPorts, 'jira' | 'jsm' | 'handovers' | 'actionLog'>,
  caller: Caller,
  { leaver }: AiStart,
): Promise<AiStartAnswer> => {
  const match = await findPerson(ports, leaver)
  if (match.found === 'none') return { started: false, found: 'none', asked: leaver }
  if (match.found === 'several') {
    return { started: false, found: 'several', people: match.people.map(personOut) }
  }
  const answer = await startHandover(ports, caller, {
    leaverAccountId: match.person.accountId,
    requestKey: null,
  })
  return {
    started: answer.created,
    found: 'one',
    leaver: personOut(match.person),
    handover: aiLabel(answer.number),
    next: continueNext,
  }
}
