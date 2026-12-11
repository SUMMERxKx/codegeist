import type { ItemStatus } from '../../platform/db/items-port'
import type { LiveItem } from './movers'

export type Decision =
  'already_moved' | 'move' | Extract<ItemStatus, 'changed' | 'archived' | 'not_allowed'>

// Handover only writes while the leaver still owns the item, so it never overwrites a change
// someone else made after the scan.
export const decide = (
  live: Pick<LiveItem, 'owner' | 'blocked'>,
  leaver: string,
  successor: string,
): Decision => {
  if (live.blocked !== null) return live.blocked
  if (live.owner === successor) return 'already_moved'
  if (live.owner === leaver) return 'move'
  return 'changed'
}
