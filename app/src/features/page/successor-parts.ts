import type { ItemsPort, StoredItem, SuccessorCount } from '../../platform/db/items-port'

export const linkLimit = 100

export type SuccessorPart = SuccessorCount & { items: StoredItem[] }

// Forge SQL answers stop at 4 MiB, so items are read one successor at a time, each up to a limit.
export const successorParts = async (
  items: Pick<ItemsPort, 'forSuccessor'>,
  handoverId: string,
  successors: SuccessorCount[],
): Promise<SuccessorPart[]> => {
  const parts: SuccessorPart[] = []
  for (const successor of successors) {
    parts.push({
      ...successor,
      items: await items.forSuccessor(handoverId, successor.accountId, linkLimit),
    })
  }
  return parts
}
