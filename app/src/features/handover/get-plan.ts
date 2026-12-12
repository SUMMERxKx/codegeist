import type { Handover } from '../../platform/db/handovers-port'
import type { ItemCount, Product, SuccessorCount } from '../../platform/db/items-port'
import type { SavedStep } from '../../platform/db/step-states-port'
import { AppError } from '../../shared/errors'
import type { SkipReason } from '../item-types/collector'
import { products } from '../item-types/item-kinds'
import type { CollectorName } from '../scan/collectors'
import { freshScanCursor, readScanCursor, scanStepKey, type ScanRun } from '../scan/scan-cursor'
import { readSuggestCursor, suggestStepKey } from '../suggest/suggest-cursor'
import type { TeamEvidence } from '../suggest/team-evidence'
import { applyProgress, type Progress } from '../apply/apply-progress'
import { planMark } from '../apply/plan-mark'
import { previewStepKey, readPreviewCursor } from '../apply/preview-cursor'
import { readPageSpace } from '../settings/page-space'
import type { HandoverPorts } from './handover-ports'
import type { HandoverRef } from './handover-ref'
import { countStates, type StateCounts } from './item-state'
import { labelPeople, type PeopleLabels } from './people-labels'

export type NotSearched = { collector: CollectorName; reason: SkipReason }

export type ScanProgress = {
  finished: boolean
  searched: number
  total: number
  notSearched: NotSearched[]
}

export type ProductGroup = { product: Product; total: number; kinds: ItemCount[] }

export type TeamSignal = Exclude<TeamEvidence['state'], 'reading'>

export type SuggestProgress = { finished: boolean; team: TeamSignal | null }

export type Review = {
  states: StateCounts
  successors: SuccessorCount[]
  people: PeopleLabels
  mark: string
}

export type PreviewProgress = {
  by: string | null
  finished: boolean
  appeared: number
  notSearched: NotSearched[]
}

export type PageLink = { written: boolean; url: string | null; spaceChosen: boolean }

export type Plan = {
  handover: Handover
  scan: ScanProgress
  suggest: SuggestProgress
  products: ProductGroup[]
  review: Review
  preview: PreviewProgress
  apply: Progress
  page: PageLink
}

const notSearchedIn = (runs: ScanRun[]): NotSearched[] =>
  runs.flatMap(({ collector, skippedFor }) =>
    skippedFor === null ? [] : [{ collector, reason: skippedFor }],
  )

const scanProgress = (handover: Handover, saved: unknown): ScanProgress => {
  const { runs } = readScanCursor(saved) ?? freshScanCursor()
  return {
    finished: handover.status !== 'scanning',
    searched: runs.filter(({ state }) => state !== 'waiting').length,
    total: runs.length,
    notSearched: notSearchedIn(runs),
  }
}

const previewProgress = (saved: SavedStep | undefined): PreviewProgress => {
  const cursor = readPreviewCursor(saved?.cursor)
  return {
    by: cursor?.by ?? null,
    finished: saved?.done === true,
    appeared: cursor?.appeared ?? 0,
    notSearched: notSearchedIn(cursor?.runs ?? []),
  }
}

const suggestProgress = (saved: SavedStep | undefined): SuggestProgress => {
  const team = readSuggestCursor(saved?.cursor)?.team.state ?? 'reading'
  return { finished: saved?.done === true, team: team === 'reading' ? null : team }
}

export const getPlan = async (
  ports: Pick<HandoverPorts, 'jira' | 'handovers' | 'items' | 'steps' | 'actionLog' | 'settings'>,
  { handoverId }: HandoverRef,
): Promise<Plan> => {
  const handover = await ports.handovers.get(handoverId)
  if (!handover) throw new AppError('NOT_VISIBLE')
  const [scanned, suggested, previewed, counts, tally, successors, logged, page, space] =
    await Promise.all([
      ports.steps.read(scanStepKey(handoverId)),
      ports.steps.read(suggestStepKey(handoverId)),
      ports.steps.read(previewStepKey(handoverId)),
      ports.items.count(handoverId),
      ports.items.tally(handoverId),
      ports.items.successors(handoverId),
      ports.actionLog.count(handoverId),
      ports.handovers.pageOf(handoverId),
      readPageSpace(ports.settings),
    ])
  const people = await labelPeople(ports.jira, [
    handover.defaultSuccessor,
    ...successors.map(({ accountId }) => accountId),
  ])
  return {
    handover,
    scan: scanProgress(handover, scanned?.cursor),
    suggest: suggestProgress(suggested),
    products: products.map((product) => {
      const kinds = counts.filter((count) => count.product === product)
      return { product, total: kinds.reduce((sum, { count }) => sum + count, 0), kinds }
    }),
    review: { states: countStates(tally), successors, people, mark: planMark(logged) },
    preview: previewProgress(previewed),
    apply: applyProgress(tally),
    page: { written: page !== undefined, url: page?.url ?? null, spaceChosen: space !== null },
  }
}
