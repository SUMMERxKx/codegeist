import type { HandoverStatus } from '../../platform/db/handovers-port'
import type { ItemType, Product } from '../../platform/db/items-port'
import type { Caller } from '../../shared/pipeline'
import { getPlan } from '../handover/get-plan'
import type { HandoverPorts } from '../handover/handover-ports'
import type { StateCounts } from '../handover/item-state'
import { readAiWrites } from '../settings/ai-writes'
import { aiLabel } from './ai-handover'
import { longestName, readText } from './ai-input'
import { findPerson } from './find-person'
import { fromPeople } from './from-people'
import { labelled, labelledOrNone, personOut, type PersonOut } from './person-out'

export type OwnerQuestion = { person: string }

export type KindCount = { product: Product; kind: ItemType; count: number; byHand: boolean }

export type OwnedHandover = {
  handover: string
  status: HandoverStatus
  preparedBy: PersonOut | null
  scanFinished: boolean
  suggestionsFinished: boolean
  kinds: KindCount[]
  states: StateCounts
  successors: (PersonOut & { items: number })[]
  moreSuccessors: number
  hiddenFromYou: number
}

// says is the answer in one sentence, so a person with no handover is never reported as owning
// nothing: Handover knows what someone owns only from a handover's scan.
type Answered = { notice: string; says: string; aiMayChange: boolean }

export type OwnerAnswer = Answered &
  (
    | { found: 'none' }
    | { found: 'several'; people: PersonOut[] }
    | { found: 'one'; person: PersonOut; handover: OwnedHandover | null }
  )

export const readOwnerQuestion = (payload: unknown): OwnerQuestion => ({
  person: readText(payload, 'person', longestName),
})

export const noHandoverWords = (name: string): string =>
  `${name} has no handover yet, so Handover has not looked at what they own. Starting a handover is a change, made only when the person chatting asks for one.`

const ownedWords = (name: string, number: number, scanFinished: boolean): string =>
  scanFinished
    ? `${aiLabel(number)} found this when it scanned what ${name} owns.`
    : `${aiLabel(number)} has not finished scanning what ${name} owns, so this is only part of it.`

export const whoOwns = async (
  ports: Pick<
    HandoverPorts,
    | 'jira'
    | 'handovers'
    | 'items'
    | 'steps'
    | 'actionLog'
    | 'settings'
    | 'sampleRecords'
    | 'confluence'
  >,
  caller: Caller,
  { person }: OwnerQuestion,
): Promise<OwnerAnswer> => {
  const [match, { allowed }] = await Promise.all([
    findPerson(ports, person),
    readAiWrites(ports.settings),
  ])
  const answered = { notice: fromPeople, aiMayChange: allowed }
  if (match.found === 'none') {
    return { ...answered, found: 'none', says: `Handover found nobody called “${person}”.` }
  }
  if (match.found === 'several') {
    return {
      ...answered,
      found: 'several',
      says: `Several people match “${person}”. Ask which one, by name and email.`,
      people: match.people.map(personOut),
    }
  }
  const named = { found: 'one' as const, person: personOut(match.person) }
  const name = match.person.displayName
  const latest = await ports.handovers.latestForLeaver(match.person.accountId)
  if (latest === undefined) {
    return { ...answered, ...named, says: noHandoverWords(name), handover: null }
  }
  const plan = await getPlan(ports, caller, { handoverId: latest.id })
  const { people } = plan.review
  return {
    ...answered,
    ...named,
    says: ownedWords(name, plan.handover.number, plan.scan.finished),
    handover: {
      handover: aiLabel(plan.handover.number),
      status: plan.handover.status,
      preparedBy: labelledOrNone(people, plan.handover.preparedBy),
      scanFinished: plan.scan.finished,
      suggestionsFinished: plan.suggest.finished,
      kinds: plan.products.flatMap(({ kinds }) =>
        kinds.map(({ product, itemType, mode, count }) => ({
          product,
          kind: itemType,
          count,
          byHand: mode === 'manual',
        })),
      ),
      states: plan.review.states,
      successors: plan.review.successors.map(({ accountId, count }) => ({
        ...labelled(people, accountId),
        items: count,
      })),
      moreSuccessors: plan.review.successorTotal - plan.review.successors.length,
      hiddenFromYou: plan.hidden,
    },
  }
}
