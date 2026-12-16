import { holdPlan, type PlanHold } from '../../platform/steps/hold-plan'
import type { LogEntry } from '../../platform/db/action-log-port'
import type { Handover } from '../../platform/db/handovers-port'
import type { Refusal, StoredItem } from '../../platform/db/items-port'
import { AppError } from '../../shared/errors'
import type { Caller } from '../../shared/pipeline'
import { handoverFor } from '../handover/handover-for'
import { itemStateOf, needsSuccessor, type ItemState } from '../handover/item-state'
import { labelPeople, type PeopleLabels } from '../handover/people-labels'
import type { ApplyPorts } from '../apply/apply-ports'
import { refusalFor } from '../suggest/successor-checks'
import { takesSuccessor } from '../suggest/takes-successor'
import type { Edit, ItemEdit } from './item-edit'
import { mustBePreparing } from '../handover/being-prepared'
import { successorChecksFor } from './successor-checks-for'

export type EditAnswer =
  { saved: true; state: ItemState; people: PeopleLabels } | { saved: false; refusal: Refusal }

// A plan waiting for approval is locked, except that the approving admin chooses a successor
// for items that have none or whose successor no longer passes the checks.
const approverChoice = (caller: Caller, item: StoredItem, edit: Edit): boolean =>
  caller.role === 'admin' &&
  edit.field === 'successor' &&
  edit.accountId !== null &&
  needsSuccessor(itemStateOf(item))

const checkEditable = (caller: Caller, handover: Handover, item: StoredItem, edit: Edit) => {
  if (edit.field === 'successor' && !takesSuccessor[item.itemType]) {
    throw new AppError('INVALID_INPUT')
  }
  if (handover.status === 'waiting' && approverChoice(caller, item, edit)) return
  mustBePreparing(handover)
}

const logged = (item: StoredItem, edit: Edit): Pick<LogEntry, 'action' | 'from' | 'to'> => {
  switch (edit.field) {
    case 'successor':
      return { action: 'choose', from: item.successor, to: edit.accountId }
    case 'included':
      return { action: edit.included ? 'include' : 'exclude', from: null, to: null }
    case 'note':
      return { action: 'note', from: null, to: null }
  }
}

const write = ({ items }: Pick<ApplyPorts, 'items'>, ref: ItemEdit) => {
  const { handoverId, itemId, edit } = ref
  switch (edit.field) {
    case 'successor':
      return items.choose(handoverId, itemId, edit.accountId)
    case 'included':
      return items.include(handoverId, itemId, edit.included)
    case 'note':
      return items.note(handoverId, itemId, edit.note)
  }
}

export const editHeldItem = async (
  ports: ApplyPorts,
  caller: Caller,
  plan: PlanHold,
  { handoverId, itemId, edit }: ItemEdit,
): Promise<EditAnswer> => {
  const handover = await handoverFor(ports.handovers, caller, handoverId)
  const item = await ports.items.get(handoverId, itemId, caller.role)
  if (!item) throw new AppError('NOT_VISIBLE')
  checkEditable(caller, handover, item, edit)
  if (edit.field === 'successor' && edit.accountId !== null) {
    const refusal = await refusalFor(successorChecksFor(ports, handover), item, edit.accountId)
    if (refusal !== null) return { saved: false, refusal }
  }
  await plan.change(async () => {
    await write(ports, { handoverId, itemId, edit })
    await ports.actionLog.add({
      handoverId,
      itemId,
      actor: caller.accountId,
      result: 'ok',
      detail: null,
      ...logged(item, edit),
    })
  })
  const saved = await ports.items.get(handoverId, itemId, caller.role)
  if (!saved) throw new AppError('NOT_VISIBLE')
  return {
    saved: true,
    state: itemStateOf(saved),
    people: await labelPeople(ports.jira, [saved.successor]),
  }
}

export const editItem = (
  ports: ApplyPorts,
  caller: Caller,
  change: ItemEdit,
): Promise<EditAnswer> =>
  holdPlan(ports, change.handoverId, (plan) => editHeldItem(ports, caller, plan, change))
