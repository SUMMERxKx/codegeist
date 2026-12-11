import type { Handover, HandoverListing, HandoverStatus } from '../../platform/db/handovers-port'
import type { HandoverPorts } from './handover-ports'

export type { Handover, HandoverListing, HandoverStatus }

export const listHandovers = (
  ports: Pick<HandoverPorts, 'handovers'>,
): Promise<HandoverListing[]> => ports.handovers.listRecent()
