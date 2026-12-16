import { holdPlan } from '../../platform/steps/hold-plan'
import type { SampleRecordsPort } from '../../platform/db/sample-records-port'
import { AppError } from '../../shared/errors'
import type { Caller } from '../../shared/pipeline'
import type { ApplyPorts } from '../apply/apply-ports'
import { mustBePreparing } from '../handover/being-prepared'
import { handoverFor } from '../handover/handover-for'
import type { HandoverRef } from '../handover/handover-ref'
import { samplePlan } from './sample-plan'

// Forge stops a screen call after 25 seconds, so rows are written this many at a time.
const rowsPerWrite = 200

export type SampleOnlyAnswer = { included: number; excluded: number; changed: number }

export const includeSampleOnly = async (
  ports: ApplyPorts & { sampleRecords: SampleRecordsPort },
  caller: Caller,
  { handoverId }: HandoverRef,
): Promise<SampleOnlyAnswer> =>
  holdPlan(ports, handoverId, async (plan) => {
    const handover = await handoverFor(ports.handovers, caller, handoverId)
    mustBePreparing(handover)
    const { items, sampleIds } = await samplePlan(ports, handoverId, caller.role)
    if (sampleIds.size === 0) throw new AppError('INVALID_INPUT')
    const toChange = (included: boolean) =>
      items
        .filter((item) => sampleIds.has(item.id) === included && item.included !== included)
        .map(({ id }) => id)
    const choose = async (itemIds: string[], included: boolean) => {
      for (let from = 0; from < itemIds.length; from += rowsPerWrite) {
        const batch = itemIds.slice(from, from + rowsPerWrite)
        await ports.items.includeMany(handoverId, batch, included)
        await ports.actionLog.addMany(
          batch.map((itemId) => ({
            handoverId,
            itemId,
            actor: caller.accountId,
            action: included ? 'include' : 'exclude',
            result: 'ok',
            from: null,
            to: null,
            detail: null,
          })),
        )
      }
    }
    const missing = toChange(true)
    const unrelated = toChange(false)
    if (missing.length + unrelated.length > 0) {
      await plan.change(async () => {
        await choose(missing, true)
        await choose(unrelated, false)
      })
    }
    return {
      included: sampleIds.size,
      excluded: items.length - sampleIds.size,
      changed: missing.length + unrelated.length,
    }
  })
