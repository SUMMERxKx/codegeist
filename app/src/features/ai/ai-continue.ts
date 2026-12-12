import type { HandoverStatus } from '../../platform/db/handovers-port'
import type { Caller } from '../../shared/pipeline'
import type { Step } from '../../shared/step'
import { handoverFor } from '../handover/handover-for'
import type { HandoverRef } from '../handover/handover-ref'
import { scanHandover } from '../scan/scan-handover'
import type { ScanPorts } from '../scan/scan-ports'
import { suggestHandover } from '../suggest/suggest-handover'
import { suggestStepKey } from '../suggest/suggest-cursor'
import type { SuggestPorts } from '../suggest/suggest-ports'
import { stillPrepared } from './still-prepared'

export type ContinueStage = 'scan' | 'suggest'

export type ContinueAnswer =
  | { handoverId: string; ready: true; status: HandoverStatus; next: string }
  | { handoverId: string; ready: false; stage: ContinueStage; step: Step; next: string }

// Forge stops a call after 25 seconds and a slice may run for 8 more, so no slice starts after 10.
export const continueBudgetMs = 10_000

export const readyNext =
  'The plan is ready. Show the items with handover-items, change them with handover-update-items, then submit with handover-submit.'

export const againNext = 'Run handover-continue again with the same handoverId to carry on.'

type Slice = { stage: ContinueStage; step: Step } | { status: HandoverStatus }

const nextSlice = async (
  ports: ScanPorts & SuggestPorts,
  caller: Caller,
  ref: HandoverRef,
): Promise<Slice> => {
  const handover = await handoverFor(ports.handovers, caller, ref.handoverId)
  if (handover.status === 'scanning') {
    return { stage: 'scan', step: await scanHandover(ports, caller, ref) }
  }
  const suggested = await ports.steps.read(suggestStepKey(ref.handoverId))
  if (handover.status === 'preparing' && suggested?.done !== true) {
    return { stage: 'suggest', step: await suggestHandover(ports, caller, ref) }
  }
  return { status: handover.status }
}

const carriesOn = (step: Step) => step.state === 'running' || step.state === 'done'

export const aiContinue = async (
  ports: ScanPorts & SuggestPorts,
  caller: Caller,
  ref: HandoverRef,
): Promise<ContinueAnswer> => {
  await stillPrepared(ports.handovers, caller, ref.handoverId)
  const started = ports.clock.now()
  for (;;) {
    const slice = await nextSlice(ports, caller, ref)
    if ('status' in slice) {
      return { handoverId: ref.handoverId, ready: true, status: slice.status, next: readyNext }
    }
    if (!carriesOn(slice.step) || ports.clock.now() - started >= continueBudgetMs) {
      return { handoverId: ref.handoverId, ready: false, ...slice, next: againNext }
    }
  }
}
