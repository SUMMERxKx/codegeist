import type { NewLogEntry } from './action-log-port'
import type { ErrorCode } from '../../shared/errors'
import type { Role } from '../../shared/role'

export type Product = 'jira' | 'confluence' | 'jsm'

export type ItemMode = 'auto' | 'manual'

export type ItemType =
  | 'work_item'
  | 'project_lead'
  | 'component_lead'
  | 'release_driver'
  | 'filter'
  | 'dashboard'
  | 'page'
  | 'blogpost'
  | 'whiteboard'
  | 'database'
  | 'folder'
  | 'smart_link'
  | 'space_owner'
  | 'approval'
  | 'request'
  | 'blocked_project'
  | 'blocked_space'

// Who found a row. A preparer sees only rows found as a preparer: what an admin found may be
// hidden from them in Jira or Confluence, so they get its count, never its title. It records who
// found the row and never proves they can still see it: visibleItems asks that on every read.
export type FoundAs = Role

export type ItemContext = Record<string, string | number | null>

export type ItemRow = {
  itemType: ItemType
  product: Product
  mode: ItemMode
  refId: string
  title: string
  url: string | null
  context: ItemContext
}

export type ItemStatus =
  'planned' | 'applied' | 'changed' | 'not_visible' | 'not_allowed' | 'archived' | 'failed'

export type ChosenBy = 'suggestion' | 'person' | 'default'

export type Refusal =
  | 'leaver'
  | 'unknown'
  | 'not_a_person'
  | 'inactive'
  | 'leaving'
  | 'not_assignable'
  | 'owns_filter_named_alike'

export type ItemReason = Refusal | ErrorCode

export type ItemPlan = {
  included: boolean
  successor: string | null
  chosenBy: ChosenBy | null
  note: string | null
  status: ItemStatus
  reason: ItemReason | null
}

export type StoredItem = ItemRow & ItemPlan & { id: string }

export type ChosenItem = StoredItem & { successor: string }

export type InheritedItem = StoredItem & { handoverId: string }

export type ItemCount = { product: Product; itemType: ItemType; mode: ItemMode; count: number }

export type ItemPlace = { itemType: ItemType; id: string }

export type ItemRef = Pick<ItemRow, 'itemType' | 'refId'>

export type ItemTally = {
  mode: ItemMode
  included: boolean
  status: ItemStatus
  chosen: boolean
  flagged: boolean
  count: number
}

export type SuccessorCount = { accountId: string; count: number }

export type Outcome = {
  status: ItemStatus
  reason: ItemReason | null
  previousOwner: string | null
}

export type PendingLog = { key: string; entry: NewLogEntry & { itemId: string } }

export type ItemsPort = {
  save: (handoverId: string, foundAs: FoundAs, items: ItemRow[]) => Promise<void>
  count: (handoverId: string, seenBy: Role) => Promise<ItemCount[]>
  list: (
    handoverId: string,
    product: Product,
    after: ItemPlace | null,
    seenBy: Role,
  ) => Promise<StoredItem[]>
  get: (handoverId: string, itemId: string, seenBy: Role) => Promise<StoredItem | undefined>
  known: (handoverId: string, refs: ItemRef[]) => Promise<ItemRef[]>
  suggest: (handoverId: string, itemId: string, successor: string | null) => Promise<void>
  choose: (handoverId: string, itemId: string, successor: string | null) => Promise<void>
  chooseForAll: (
    handoverId: string,
    successor: string,
    itemTypes: ItemType[],
    onlyUnchosen: boolean,
    seenBy: Role,
  ) => Promise<number>
  include: (handoverId: string, itemId: string, included: boolean) => Promise<void>
  includeMany: (handoverId: string, itemIds: string[], included: boolean) => Promise<void>
  note: (handoverId: string, itemId: string, note: string | null) => Promise<void>
  flag: (
    handoverId: string,
    itemId: string,
    status: ItemStatus,
    reason: ItemReason | null,
  ) => Promise<void>
  pending: (handoverId: string, itemType: ItemType, limit: number) => Promise<ChosenItem[]>
  record: (
    handoverId: string,
    itemId: string,
    outcome: Outcome,
    log: PendingLog,
  ) => Promise<boolean>
  pendingLogs: (handoverId: string) => Promise<PendingLog[]>
  acknowledgeLog: (handoverId: string, itemId: string, key: string) => Promise<void>
  retryFailed: (handoverId: string) => Promise<number>
  forgetPreparerFinds: (handoverId: string) => Promise<number>
  tally: (handoverId: string, seenBy: Role) => Promise<ItemTally[]>
  successors: (
    handoverId: string,
    seenBy: Role,
    after: SuccessorCount | null,
  ) => Promise<SuccessorCount[]>
  countSuccessors: (handoverId: string, seenBy: Role) => Promise<number>
  forSuccessor: (handoverId: string, accountId: string, limit: number) => Promise<StoredItem[]>
  checklist: (handoverId: string, limit: number) => Promise<StoredItem[]>
  inheritedBy: (accountId: string, limit: number) => Promise<InheritedItem[]>
  titled: (
    handoverId: string,
    titles: string[],
    seenBy: Role,
    limit: number,
  ) => Promise<StoredItem[]>
}
