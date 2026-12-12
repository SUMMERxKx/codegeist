import type {
  Collector,
  CollectorPorts,
  Found,
  SkipReason,
} from '../../../src/features/item-types/collector'
import type { Role } from '../../../src/shared/role'

export type CollectedAll = { found: Found[]; skipped: SkipReason | null; calls: number }

const maxCalls = 100

export const collectAll = async (
  collector: Collector<unknown>,
  ports: CollectorPorts,
  leaver: string,
  role: Role = 'admin',
): Promise<CollectedAll> => {
  const found: Found[] = []
  let page = collector.first
  for (let calls = 1; calls <= maxCalls; calls += 1) {
    const collected = await collector.collect(ports, { leaver, role }, page)
    if ('skipped' in collected) return { found, skipped: collected.skipped, calls }
    found.push(...collected.found)
    if (collected.next === null) return { found, skipped: null, calls }
    page = JSON.parse(JSON.stringify(collected.next)) as unknown
  }
  throw new Error(`collector still going after ${String(maxCalls)} calls`)
}
