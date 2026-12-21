import type { HandoverPorts } from '../handover/handover-ports'
import { longestName, readText } from './ai-input'
import { findPerson } from './find-person'
import { personOut, type PersonOut } from './person-out'

export type PersonQuestion = { person: string }

export type PersonCheck =
  | { found: 'none'; asked: string; next: string }
  | { found: 'several'; people: PersonOut[]; next: string }
  | { found: 'one'; person: PersonOut; next: string }

export const nobodyNext =
  'Nobody on this site matches. Tell the person so, and do not call a change action with this name.'

export const severalNext =
  'Several people match. List them and ask which one is meant; never guess. Check the chosen one again.'

export const oneNext = 'Pass this name, or this email when others share the name, to the change.'

export const readPersonQuestion = (payload: unknown): PersonQuestion => ({
  person: readText(payload, 'person', longestName),
})

// Rovo shows its confirmation card before a change runs, so a name is checked first: a card is
// never shown for a person who is not on the site.
export const checkPerson = async (
  ports: Pick<HandoverPorts, 'jira'>,
  { person }: PersonQuestion,
): Promise<PersonCheck> => {
  const match = await findPerson(ports, person)
  if (match.found === 'none') return { found: 'none', asked: person, next: nobodyNext }
  if (match.found === 'several') {
    return { found: 'several', people: match.people.map(personOut), next: severalNext }
  }
  return { found: 'one', person: personOut(match.person), next: oneNext }
}
