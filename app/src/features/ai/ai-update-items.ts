import type { Refusal, StoredItem } from '../../platform/db/items-port'
import { AppError } from '../../shared/errors'
import type { Caller } from '../../shared/pipeline'
import type { ApplyPorts } from '../apply/apply-ports'
import { readHandoverRef, type HandoverRef } from '../handover/handover-ref'
import { editItem } from '../review/edit-item'
import { longestNote, type Edit } from '../review/item-edit'
import { takesSuccessor } from '../suggest/takes-successor'
import {
  longestName,
  readOptionalBoolean,
  readOptionalText,
  readReason,
  readText,
} from './ai-input'
import { findPerson } from './find-person'
import { personOut, type PersonOut } from './person-out'
import { stillPrepared } from './still-prepared'

export const mostItems = 50

export type AiItemsChange = HandoverRef & {
  itemIds: string[]
  successor: string | null
  include: boolean | null
  note: string | null
  reason: string
}

export type ItemRefused = { itemId: string; refusal: Refusal }

export type AiItemsAnswer =
  | { changed: false; found: 'none'; asked: string }
  | { changed: false; found: 'several'; people: PersonOut[] }
  | { changed: true; items: number; successor: PersonOut | null; refused: ItemRefused[] }

const itemIdPattern = /^[1-9]\d{0,18}$/

const readItemIds = (payload: unknown): string[] => {
  const ids = [
    ...new Set(
      readText(payload, 'itemIds', 64 * mostItems)
        .split(/[\s,]+/)
        .filter((id) => id !== ''),
    ),
  ]
  if (ids.length === 0 || ids.length > mostItems || ids.some((id) => !itemIdPattern.test(id))) {
    throw new AppError('INVALID_INPUT')
  }
  return ids
}

export const readAiItemsChange = (payload: unknown): AiItemsChange => {
  const change = {
    ...readHandoverRef(payload),
    itemIds: readItemIds(payload),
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

const itemsOf = async (ports: ApplyPorts, caller: Caller, change: AiItemsChange) => {
  const items = await Promise.all(
    change.itemIds.map((itemId) => ports.items.get(change.handoverId, itemId, caller.role)),
  )
  const found = items.filter((item): item is StoredItem => item !== undefined)
  if (found.length !== items.length) throw new AppError('NOT_VISIBLE')
  return found
}

export const aiUpdateItems = async (
  ports: ApplyPorts,
  caller: Caller,
  change: AiItemsChange,
): Promise<AiItemsAnswer> => {
  await stillPrepared(ports.handovers, caller, change.handoverId)
  const items = await itemsOf(ports, caller, change)
  if (change.successor !== null && items.some(({ itemType }) => !takesSuccessor[itemType])) {
    throw new AppError('INVALID_INPUT')
  }
  const match = change.successor === null ? null : await findPerson(ports, change.successor)
  if (match?.found === 'none')
    return { changed: false, found: 'none', asked: change.successor ?? '' }
  if (match?.found === 'several') {
    return { changed: false, found: 'several', people: match.people.map(personOut) }
  }
  const successor = match === null ? null : match.person
  const refused: ItemRefused[] = []
  for (const { id: itemId } of items) {
    for (const edit of editsFor(change, successor?.accountId ?? null)) {
      const answer = await editItem(ports, caller, { handoverId: change.handoverId, itemId, edit })
      if (!answer.saved) refused.push({ itemId, refusal: answer.refusal })
    }
  }
  return {
    changed: true,
    items: items.length,
    successor: successor === null ? null : personOut(successor),
    refused,
  }
}
