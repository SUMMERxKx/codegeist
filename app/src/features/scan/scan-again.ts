import type { StepDeps } from '../../platform/steps/run-slice'
import { restartSteps } from '../../platform/steps/restart-steps'
import type { HandoversPort } from '../../platform/db/handovers-port'
import { AppError } from '../../shared/errors'
import type { HandoverRef } from '../handover/handover-ref'
import { suggestStepKey } from '../suggest/suggest-cursor'
import { scanStepKey } from './scan-cursor'

export type ScanAgainAnswer = { restarted: boolean }

export const scanAgain = async (
  ports: StepDeps & { handovers: HandoversPort },
  { handoverId }: HandoverRef,
): Promise<ScanAgainAnswer> => {
  const handover = await ports.handovers.get(handoverId)
  if (!handover) throw new AppError('NOT_VISIBLE')
  if (handover.status !== 'preparing') throw new AppError('INVALID_INPUT')
  const keys = [scanStepKey(handoverId), suggestStepKey(handoverId)]
  return {
    restarted: await restartSteps(ports, keys, async () => {
      await ports.handovers.move(handoverId, 'preparing', 'scanning')
    }),
  }
}
