import type { Handover } from '../../platform/db/handovers-port'
import type { ApplyPorts } from '../apply/apply-ports'
import { lookupsFor } from '../suggest/lookups'
import type { SuccessorChecks } from '../suggest/successor-checks'

export const successorChecksFor = (ports: ApplyPorts, handover: Handover): SuccessorChecks => ({
  ports,
  lookups: lookupsFor(ports, handover.leaverAccountId),
  leaver: handover.leaverAccountId,
})
