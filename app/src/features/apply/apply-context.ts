import type { Handover } from '../../platform/db/handovers-port'
import { successorChecksFor } from '../review/successor-checks-for'
import type { SuccessorChecks } from '../suggest/successor-checks'
import type { ApplyPorts } from './apply-ports'
import type { AppliedBy } from './record-outcome'

export type ApplyContext = {
  ports: ApplyPorts
  handover: Handover
  by: AppliedBy
  checks: SuccessorChecks
}

export const applyContext = (
  ports: ApplyPorts,
  handover: Handover,
  actor: string,
): ApplyContext => ({
  ports,
  handover,
  by: { handoverId: handover.id, actor },
  checks: successorChecksFor(ports, handover),
})
