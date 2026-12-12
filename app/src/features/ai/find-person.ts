import { findPeople, type Person } from '../handover/find-people'
import type { HandoverPorts } from '../handover/handover-ports'

export type PersonMatch =
  { found: 'one'; person: Person } | { found: 'several'; people: Person[] } | { found: 'none' }

export const choicesShown = 5

export const findPerson = async (
  ports: Pick<HandoverPorts, 'jira'>,
  text: string,
): Promise<PersonMatch> => {
  const people = await findPeople(ports, { query: text })
  const named = people.filter(({ displayName }) => displayName.toLowerCase() === text.toLowerCase())
  const candidates = named.length > 0 ? named : people
  const [only] = candidates
  if (only === undefined) return { found: 'none' }
  if (candidates.length === 1) return { found: 'one', person: only }
  return { found: 'several', people: candidates.slice(0, choicesShown) }
}
