import { randomUUID } from 'node:crypto'
import type { Outcome, PendingLog } from '../../platform/db/items-port'
import type { ApplyPorts } from './apply-ports'

export type AppliedBy = { handoverId: string; actor: string }

export type Moved = { id: string; successor: string }

type LogPorts = Pick<ApplyPorts, 'items' | 'actionLog'>

const writeLog = async ({ items, actionLog }: LogPorts, { key, entry }: PendingLog) => {
  await actionLog.addOnce(key, entry)
  await items.acknowledgeLog(entry.handoverId, entry.itemId, key)
}

// Writes the log entries an earlier run stored with their items but did not get to write.
export const finishLogs = async (ports: LogPorts, handoverId: string): Promise<void> => {
  for (;;) {
    const pending = await ports.items.pendingLogs(handoverId)
    if (pending.length === 0) return
    for (const log of pending) await writeLog(ports, log)
  }
}

// Forge SQL runs one statement at a time, so the item is stored together with the log entry it
// owes. The entry is then copied to the log, and one left behind is finished by the next run.
export const recordOutcome = async (
  ports: LogPorts,
  { handoverId, actor }: AppliedBy,
  { id, successor }: Moved,
  outcome: Outcome,
): Promise<void> => {
  const log: PendingLog = {
    key: randomUUID(),
    entry: {
      handoverId,
      itemId: id,
      actor,
      action: 'move',
      result: outcome.status,
      from: outcome.previousOwner,
      to: successor,
      detail: outcome.reason,
    },
  }
  if (await ports.items.record(handoverId, id, outcome, log)) await writeLog(ports, log)
}
