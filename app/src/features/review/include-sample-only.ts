import { holdPlan } from '../../platform/steps/hold-plan'
import type { SampleRecordsPort } from '../../platform/db/sample-records-port'
import { AppError } from '../../shared/errors'
import type { Caller } from '../../shared/pipeline'
import type { ApplyPorts } from '../apply/apply-ports'
import { mustBePreparing } from '../handover/being-prepared'
import { handoverFor } from '../handover/handover-for'
import type { HandoverRef } from '../handover/handover-ref'
import { editHeldItem } from './edit-item'
import { samplePlan } from './sample-plan'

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
    let changed = 0
    for (const item of items) {
      const included = sampleIds.has(item.id)
      if (item.included === included) continue
      await editHeldItem(ports, caller, plan, {
        handoverId,
        itemId: item.id,
        edit: { field: 'included', included },
      })
      changed++
    }
    return { included: sampleIds.size, excluded: items.length - sampleIds.size, changed }
  })
