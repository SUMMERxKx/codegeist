import { successorPageSize } from '../../platform/db/items'
import type { ItemsPort, SuccessorCount } from '../../platform/db/items-port'

export const everySuccessor = async (
  items: Pick<ItemsPort, 'successors'>,
  handoverId: string,
): Promise<SuccessorCount[]> => {
  const all: SuccessorCount[] = []
  let after: SuccessorCount | null = null
  do {
    const found: SuccessorCount[] = await items.successors(handoverId, 'admin', after)
    all.push(...found)
    after = found.length === successorPageSize ? (found.at(-1) ?? null) : null
  } while (after)
  return all
}
