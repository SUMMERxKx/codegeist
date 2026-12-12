import type { Handover } from '../../platform/db/handovers-port'
import type { ItemType } from '../../platform/db/items-port'
import { runSlice, type StepJob } from '../../platform/steps/run-slice'
import type { Caller } from '../../shared/pipeline'
import { AppError } from '../../shared/errors'
import type { Step } from '../../shared/step'
import type { HandoverRef } from '../handover/handover-ref'
import { applyContext, type ApplyContext } from './apply-context'
import {
  applyOrder,
  applyStepKey,
  freshApplyCursor,
  readApplyCursor,
  type ApplyCursor,
} from './apply-cursor'
import { applyProgress } from './apply-progress'
import type { ApplyPorts } from './apply-ports'
import { moveItem } from './move-item'
import { moveWorkItems, type Advanced } from './move-work-items'
import { movers } from './movers'

export const applySliceSize = 10

const moveSome = async (
  context: ApplyContext,
  cursor: ApplyCursor,
  kind: ItemType,
  hasTime: () => boolean,
): Promise<Advanced> => {
  const mover = movers[kind]
  if (mover === undefined) return moveWorkItems(context, cursor)
  const pending = await context.ports.items.pending(context.handover.id, kind, applySliceSize)
  if (pending.length === 0) return { cursor: { ...cursor, kind: cursor.kind + 1 }, waiting: false }
  for (const [index, item] of pending.entries()) {
    if (index > 0 && !hasTime()) break
    await moveItem(context, mover, item)
  }
  return { cursor, waiting: false }
}

export const applyJob = (
  ports: ApplyPorts,
  handover: Handover,
  caller: Caller,
): StepJob<ApplyCursor> => ({
  key: applyStepKey(handover.id),
  begin: (saved) => Promise.resolve(readApplyCursor(saved?.cursor) ?? freshApplyCursor()),
  slice: async (cursor, hasTime) => {
    const context = applyContext(ports, handover, caller.accountId)
    let at = cursor
    let calls = 0
    for (
      let kind = applyOrder[at.kind];
      kind !== undefined && (calls === 0 || hasTime());
      kind = applyOrder[at.kind]
    ) {
      try {
        const advanced = await moveSome(context, at, kind, hasTime)
        at = advanced.cursor
        calls += 1
        if (advanced.waiting) break
      } catch (error) {
        if (calls === 0 || !(error instanceof AppError)) throw error
        break
      }
    }
    const finished = at.kind >= applyOrder.length
    if (finished) await ports.handovers.close(handover.id, 'applying', 'done')
    return { cursor: at, ...applyProgress(await ports.items.tally(handover.id, 'admin')), finished }
  },
})

export const applyHandover = async (
  ports: ApplyPorts,
  caller: Caller,
  { handoverId }: HandoverRef,
): Promise<Step> => {
  const handover = await ports.handovers.get(handoverId)
  if (!handover) throw new AppError('NOT_VISIBLE')
  if (handover.status !== 'applying') throw new AppError('INVALID_INPUT')
  return runSlice(ports, applyJob(ports, handover, caller))
}
