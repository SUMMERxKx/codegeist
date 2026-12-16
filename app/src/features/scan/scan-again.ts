import { holdPlan } from '../../platform/steps/hold-plan'
import type { StepDeps } from '../../platform/steps/run-slice'
import { restartSteps } from '../../platform/steps/restart-steps'
import type { HandoversPort } from '../../platform/db/handovers-port'
import type { Caller } from '../../shared/pipeline'
import { handoverFor } from '../handover/handover-for'
import type { HandoverRef } from '../handover/handover-ref'
import { mustBePreparing } from '../handover/being-prepared'
import { suggestStepKey } from '../suggest/suggest-cursor'
import { scanStepKey } from './scan-cursor'

export type ScanAgainAnswer = { restarted: boolean }

export const scanAgain = async (
  ports: StepDeps & { handovers: HandoversPort },
  caller: Caller,
  { handoverId }: HandoverRef,
): Promise<ScanAgainAnswer> =>
  holdPlan(ports, handoverId, async () => {
    const handover = await handoverFor(ports.handovers, caller, handoverId)
    mustBePreparing(handover)
    const keys = [scanStepKey(handoverId), suggestStepKey(handoverId)]
    return {
      restarted: await restartSteps(ports, keys, async () => {
        await ports.handovers.move(handoverId, handover.status, 'scanning')
      }),
    }
  })
