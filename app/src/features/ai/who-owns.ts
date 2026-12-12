import type { HandoverStatus } from '../../platform/db/handovers-port'
import type { ItemType, Product } from '../../platform/db/items-port'
import type { Caller } from '../../shared/pipeline'
import { getPlan } from '../handover/get-plan'
import type { HandoverPorts } from '../handover/handover-ports'
import type { StateCounts } from '../handover/item-state'
import { longestName, readText } from './ai-input'
import { findPerson } from './find-person'
import { fromPeople } from './from-people'
import { labelled, labelledOrNone, personOut, type PersonOut } from './person-out'

export type OwnerQuestion = { person: string }

export type KindCount = { product: Product; kind: ItemType; count: number; byHand: boolean }

export type OwnedHandover = {
  handoverId: string
  number: number
  status: HandoverStatus
  preparedBy: PersonOut | null
  scanFinished: boolean
  suggestionsFinished: boolean
  kinds: KindCount[]
  states: StateCounts
  successors: (PersonOut & { items: number })[]
  hiddenFromYou: number
}

export type OwnerAnswer =
  | { notice: string; found: 'none'; asked: string }
  | { notice: string; found: 'several'; people: PersonOut[] }
  | { notice: string; found: 'one'; person: PersonOut; handover: OwnedHandover | null }

export const readOwnerQuestion = (payload: unknown): OwnerQuestion => ({
  person: readText(payload, 'person', longestName),
})

export const whoOwns = async (
  ports: Pick<HandoverPorts, 'jira' | 'handovers' | 'items' | 'steps' | 'actionLog' | 'settings'>,
  caller: Caller,
  { person }: OwnerQuestion,
): Promise<OwnerAnswer> => {
  const match = await findPerson(ports, person)
  if (match.found === 'none') return { notice: fromPeople, found: 'none', asked: person }
  if (match.found === 'several') {
    return { notice: fromPeople, found: 'several', people: match.people.map(personOut) }
  }
  const latest = await ports.handovers.latestForLeaver(match.person.accountId)
  const answer = { notice: fromPeople, found: 'one' as const, person: personOut(match.person) }
  if (latest === undefined) return { ...answer, handover: null }
  const plan = await getPlan(ports, caller, { handoverId: latest.id })
  const { people } = plan.review
  return {
    ...answer,
    handover: {
      handoverId: plan.handover.id,
      number: plan.handover.number,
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
      hiddenFromYou: plan.hidden,
    },
  }
}
