import type { Handover } from '../../platform/db/handovers-port'
import type { ItemCount, Product } from '../../platform/db/items-port'
import { AppError } from '../../shared/errors'
import type { SkipReason } from '../item-types/collector'
import type { CollectorName } from '../scan/collectors'
import { freshScanCursor, readScanCursor, scanStepKey } from '../scan/scan-cursor'
import type { HandoverPorts } from './handover-ports'
import type { HandoverRef } from './handover-ref'

export type NotSearched = { collector: CollectorName; reason: SkipReason }

export type ScanProgress = {
  finished: boolean
  searched: number
  total: number
  notSearched: NotSearched[]
}

export type ProductGroup = { product: Product; total: number; kinds: ItemCount[] }

export type Plan = { handover: Handover; scan: ScanProgress; products: ProductGroup[] }

export const products: readonly Product[] = ['jira', 'confluence', 'jsm']

const scanProgress = (handover: Handover, saved: unknown): ScanProgress => {
  const { runs } = readScanCursor(saved) ?? freshScanCursor()
  return {
    finished: handover.status !== 'scanning',
    searched: runs.filter(({ state }) => state !== 'waiting').length,
    total: runs.length,
    notSearched: runs.flatMap(({ collector, skippedFor }) =>
      skippedFor === null ? [] : [{ collector, reason: skippedFor }],
    ),
  }
}

export const getPlan = async (
  ports: Pick<HandoverPorts, 'handovers' | 'items' | 'steps'>,
  { handoverId }: HandoverRef,
): Promise<Plan> => {
  const handover = await ports.handovers.get(handoverId)
  if (!handover) throw new AppError('NOT_VISIBLE')
  const [saved, counts] = await Promise.all([
    ports.steps.read(scanStepKey(handoverId)),
    ports.items.count(handoverId),
  ])
  return {
    handover,
    scan: scanProgress(handover, saved?.cursor),
    products: products.map((product) => {
      const kinds = counts.filter((count) => count.product === product)
      return { product, total: kinds.reduce((sum, { count }) => sum + count, 0), kinds }
    }),
  }
}
