import { holdPlan } from '../../platform/steps/hold-plan'
import type { HandoverStatus } from '../../platform/db/handovers-port'
import { holdSteps } from '../../platform/steps/hold-steps'
import { AppError } from '../../shared/errors'
import type { Caller } from '../../shared/pipeline'
import type { HandoverRef } from '../handover/handover-ref'
import type { ApplyPorts } from '../apply/apply-ports'
import { logAction } from '../apply/log-action'
import { previewStepKey } from '../apply/preview-cursor'
import { scanStepKey } from '../scan/scan-cursor'
import { suggestStepKey } from '../suggest/suggest-cursor'

export type CancelAnswer = { cancelled: boolean }

const cancellable: readonly HandoverStatus[] = ['scanning', 'preparing', 'sent_back', 'waiting']

// The steps' leases make sure no scan, suggestion or check is part way through a slice, and
// their saved places are kept, so the cancelled plan still shows how far it got.
export const cancelHandover = async (
  ports: ApplyPorts,
  caller: Caller,
  { handoverId }: HandoverRef,
): Promise<CancelAnswer> =>
  holdPlan(ports, handoverId, async () => {
    const handover = await ports.handovers.get(handoverId)
    if (!handover) throw new AppError('NOT_VISIBLE')
    if (!cancellable.includes(handover.status)) throw new AppError('INVALID_INPUT')
    const keys = [scanStepKey(handoverId), suggestStepKey(handoverId), previewStepKey(handoverId)]
    const cancelled = await holdSteps(ports, keys, async () => {
      if (!(await ports.handovers.close(handoverId, handover.status, 'cancelled'))) {
        throw new AppError('CONFLICT')
      }
    })
    if (cancelled) await logAction(ports, handoverId, caller.accountId, 'cancel')
    return { cancelled }
  })
