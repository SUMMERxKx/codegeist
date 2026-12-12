import type { Handover } from '../../platform/db/handovers-port'
import type { Caller } from '../../shared/pipeline'

// A Jira admin may work on any handover. A preparer works only on the ones they prepare, and
// never on their own, so nobody chooses who takes over their work.
export const mayWorkOn = (caller: Caller, handover: Handover): boolean =>
  caller.role === 'admin' ||
  (handover.preparedBy === caller.accountId && handover.leaverAccountId !== caller.accountId)
