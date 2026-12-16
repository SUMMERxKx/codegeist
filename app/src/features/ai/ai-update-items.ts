import type { ItemType, Product, Refusal, StoredItem } from '../../platform/db/items-port'
import { AppError } from '../../shared/errors'
import type { Caller } from '../../shared/pipeline'
import type { ApplyPorts } from '../apply/apply-ports'
import { visibleItems } from '../handover/visible-items'
import { editItem } from '../review/edit-item'
import { longestNote, type Edit } from '../review/item-edit'
import { takesSuccessor } from '../suggest/takes-successor'
import { aiLabel, preparedAiHandover, readAiHandover, type AiHandoverRef } from './ai-handover'
import {
  longestName,
  readOptionalBoolean,
  readOptionalText,
  readReason,
  readText,
} from './ai-input'
import { findPerson } from './find-person'
import { fromPeople } from './from-people'
import { personOut, type PersonOut } from './person-out'

export const mostItems = 50
const longestTitle = 512

// Items are named by title, one per line, so Rovo's confirmation card shows what changes. A
// title shared by several items is refused with the choices, and an item id from a Handover
// answer picks one of them.
export type AiItemsChange = AiHandoverRef & {
  items: string[]
  successor: string | null
  include: boolean | null
  note: string | null
  reason: string
}

export type ItemChoice = { itemId: string; title: string; kind: ItemType; product: Product }

export type ItemRefused = { title: string; refusal: Refusal }

type Unchanged = { changed: false; handover: string; notice: string }

export type AiItemsAnswer =
  | (Unchanged & { found: 'none'; asked: string })
  | (Unchanged & { found: 'several'; people: PersonOut[] })
  | (Unchanged & { unclear: { asked: string; choices: ItemChoice[] }[]; missing: string[] })
  | {
      changed: true
      handover: string
      items: string[]
      successor: PersonOut | null
      refused: ItemRefused[]
    }

const itemIdPattern = /^[1-9]\d{0,18}$/

const readItems = (payload: unknown): string[] => {
  const items = [
    ...new Set(
      readText(payload, 'items', (longestTitle + 1) * mostItems)
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line !== ''),
    ),
  ]
  if (items.length > mostItems || items.some((item) => item.length > longestTitle)) {
    throw new AppError('INVALID_INPUT')
  }
  return items
}

export const readAiItemsChange = (payload: unknown): AiItemsChange => {
  const change = {
    ...readAiHandover(payload),
    items: readItems(payload),
    successor: readOptionalText(payload, 'successor', longestName),
    include: readOptionalBoolean(payload, 'include'),
    note: readOptionalText(payload, 'note', longestNote),
    reason: readReason(payload),
  }
  if (change.successor === null && change.include === null && change.note === null) {
    throw new AppError('INVALID_INPUT')
  }
  return change
}

const editsFor = (change: AiItemsChange, successor: string | null): Edit[] => [
  ...(successor === null ? [] : [{ field: 'successor' as const, accountId: successor }]),
  ...(change.include === null ? [] : [{ field: 'included' as const, included: change.include }]),
  ...(change.note === null ? [] : [{ field: 'note' as const, note: change.note }]),
]

const choiceOf = ({ id, title, itemType, product }: StoredItem): ItemChoice => ({
  itemId: id,
  title,
  kind: itemType,
  product,
})

type Matched =
  | { clear: true; items: StoredItem[] }
  | { clear: false; unclear: { asked: string; choices: ItemChoice[] }[]; missing: string[] }

const matchItems = async (
  ports: ApplyPorts,
  caller: Caller,
  handoverId: string,
  asked: string[],
): Promise<Matched> => {
  const titled = await ports.items.titled(handoverId, asked, caller.role, mostItems * 4)
  const byId = await Promise.all(
    asked.map((line) =>
      itemIdPattern.test(line)
        ? ports.items.get(handoverId, line, caller.role)
        : Promise.resolve(undefined),
    ),
  )
  const stored = [...titled, ...byId.flatMap((item) => item ?? [])]
  const { items: visible } = await visibleItems(ports, caller.role, stored)
  const matches = asked.map((line) => {
    const found = visible.filter(({ id, title }) => title === line || id === line)
    return { asked: line, items: [...new Map(found.map((item) => [item.id, item])).values()] }
  })
  const missing = matches.filter(({ items }) => items.length === 0).map(({ asked: line }) => line)
  const unclear = matches
    .filter(({ items }) => items.length > 1)
    .map(({ asked: line, items }) => ({ asked: line, choices: items.map(choiceOf) }))
  if (missing.length > 0 || unclear.length > 0) return { clear: false, unclear, missing }
  return {
    clear: true,
    items: [
      ...new Map(matches.flatMap(({ items }) => items).map((item) => [item.id, item])).values(),
    ],
  }
}

export const aiUpdateItems = async (
  ports: ApplyPorts,
  caller: Caller,
  change: AiItemsChange,
): Promise<AiItemsAnswer> => {
  const handover = await preparedAiHandover(ports.handovers, caller, change)
  const label = aiLabel(handover.number)
  const unchanged = { changed: false as const, handover: label, notice: fromPeople }
  const matched = await matchItems(ports, caller, handover.id, change.items)
  if (!matched.clear) {
    return { ...unchanged, unclear: matched.unclear, missing: matched.missing }
  }
  const { items } = matched
  if (change.successor !== null && items.some(({ itemType }) => !takesSuccessor[itemType])) {
    throw new AppError('INVALID_INPUT')
  }
  const match = change.successor === null ? null : await findPerson(ports, change.successor)
  if (match?.found === 'none') {
    return { ...unchanged, found: 'none', asked: change.successor ?? '' }
  }
  if (match?.found === 'several') {
    return { ...unchanged, found: 'several', people: match.people.map(personOut) }
  }
  const successor = match === null ? null : match.person
  const refused: ItemRefused[] = []
  for (const { id: itemId, title } of items) {
    for (const edit of editsFor(change, successor?.accountId ?? null)) {
      const answer = await editItem(ports, caller, { handoverId: handover.id, itemId, edit })
      if (!answer.saved) refused.push({ title, refusal: answer.refusal })
    }
  }
  return {
    changed: true,
    handover: label,
    items: items.map(({ title }) => title),
    successor: successor === null ? null : personOut(successor),
    refused,
  }
}
