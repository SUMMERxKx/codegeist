import { planRevision } from '../../platform/steps/hold-plan'
import type { LogAction, LogEntry } from '../../platform/db/action-log-port'
import type { Handover } from '../../platform/db/handovers-port'
import type { ItemCount, Product, SuccessorCount } from '../../platform/db/items-port'
import type { SavedStep } from '../../platform/db/step-states-port'
import type { Caller } from '../../shared/pipeline'
import type { Role } from '../../shared/role'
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
import { isBeingPrepared } from './being-prepared'
import { handoverFor } from './handover-for'
import type { HandoverPorts } from './handover-ports'
import type { HandoverRef } from './handover-ref'
import { countStates, type StateCounts } from './item-state'
import { labelPeople, type PeopleLabels } from './people-labels'
import { visibleItems } from './visible-items'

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

export type AiChange = {
  action: LogAction
  title: string | null
  hidden: boolean
  to: string | null
  by: string
  reason: string | null
}

export type ThroughAi = { count: number; latest: AiChange[] }

export type Review = {
  states: StateCounts
  successors: SuccessorCount[]
  successorTotal: number
  people: PeopleLabels
  mark: string
  throughAi: ThroughAi
}

export type PreviewProgress = {
  by: string | null
  finished: boolean
  appeared: number
  notSearched: NotSearched[]
}

export type PageLink = { written: boolean; url: string | null; spaceChosen: boolean }

export type SentBack = { by: string; note: string | null }

export type Plan = {
  handover: Handover
  role: Role
  hasSampleRows: boolean
  hidden: number
  sentBack: SentBack | null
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

const totalOf = (counts: ItemCount[]) => counts.reduce((sum, { count }) => sum + count, 0)

const sentBackIn = async (
  ports: Pick<HandoverPorts, 'actionLog'>,
  handover: Handover,
): Promise<SentBack | null> => {
  if (handover.status !== 'sent_back') return null
  const logged = await ports.actionLog.latest(handover.id, 'send_back')
  return logged ? { by: logged.actor, note: logged.detail } : null
}

const titlesOf = async (
  ports: Pick<HandoverPorts, 'items' | 'jira' | 'confluence'>,
  caller: Caller,
  handoverId: string,
  entries: LogEntry[],
): Promise<Map<string, string>> => {
  const itemIds = [...new Set(entries.flatMap(({ itemId }) => (itemId === null ? [] : [itemId])))]
  const items = await Promise.all(
    itemIds.map((itemId) => ports.items.get(handoverId, itemId, caller.role)),
  )
  const visible = await visibleItems(
    ports,
    caller.role,
    items.flatMap((item) => item ?? []),
  )
  return new Map(visible.items.map(({ id, title }) => [id, title]))
}

const throughAiIn = async (
  ports: Pick<HandoverPorts, 'items' | 'actionLog' | 'jira' | 'confluence'>,
  caller: Caller,
  handoverId: string,
): Promise<ThroughAi> => {
  const [count, entries] = await Promise.all([
    ports.actionLog.countThroughAi(handoverId),
    ports.actionLog.throughAi(handoverId),
  ])
  const titles = await titlesOf(ports, caller, handoverId, entries)
  return {
    count,
    latest: entries.map(({ action, itemId, to, actor, detail }) => {
      const title = itemId === null ? null : (titles.get(itemId) ?? null)
      const hidden = itemId !== null && title === null
      return { action, title, hidden, to, by: actor, reason: hidden ? null : detail }
    }),
  }
}

export const getPlan = async (
  ports: Pick<
    HandoverPorts,
    | 'jira'
    | 'confluence'
    | 'handovers'
    | 'items'
    | 'steps'
    | 'actionLog'
    | 'settings'
    | 'sampleRecords'
  >,
  caller: Caller,
  { handoverId }: HandoverRef,
): Promise<Plan> => {
  // Read before the plan itself: a change that lands while the plan is read then leaves this
  // mark behind, and the plan has to be looked at again before it can be approved.
  const revision = await planRevision(ports.steps, handoverId)
  const handover = await handoverFor(ports.handovers, caller, handoverId)
  const [
    scanned,
    suggested,
    previewed,
    counts,
    everything,
    tally,
    successors,
    successorTotal,
    page,
    space,
    throughAi,
  ] = await Promise.all([
    ports.steps.read(scanStepKey(handoverId)),
    ports.steps.read(suggestStepKey(handoverId)),
    ports.steps.read(previewStepKey(handoverId)),
    ports.items.count(handoverId, caller.role),
    caller.role === 'admin' ? undefined : ports.items.count(handoverId, 'admin'),
    ports.items.tally(handoverId, caller.role),
    ports.items.successors(handoverId, caller.role, null),
    ports.items.countSuccessors(handoverId, caller.role),
    ports.handovers.pageOf(handoverId),
    readPageSpace(ports.settings),
    throughAiIn(ports, caller, handoverId),
  ])
  const sentBack = await sentBackIn(ports, handover)
  const people = await labelPeople(ports.jira, [
    handover.preparedBy,
    handover.defaultSuccessor,
    sentBack?.by ?? null,
    ...successors.map(({ accountId }) => accountId),
    ...throughAi.latest.flatMap(({ by, to }) => [by, to]),
  ])
  return {
    handover,
    role: caller.role,
    hasSampleRows:
      isBeingPrepared(handover.status) &&
      (await ports.sampleRecords.hasPlanRows(handoverId, caller.role)),
    hidden: everything === undefined ? 0 : totalOf(everything) - totalOf(counts),
    sentBack,
    scan: scanProgress(handover, scanned?.cursor),
    suggest: suggestProgress(suggested),
    products: products.map((product) => {
      const kinds = counts.filter((count) => count.product === product)
      return { product, total: totalOf(kinds), kinds }
    }),
    review: {
      states: countStates(tally),
      successors,
      successorTotal,
      people,
      mark: planMark(revision),
      throughAi,
    },
    preview: previewProgress(previewed),
    apply: applyProgress(tally),
    page: { written: page !== undefined, url: page?.url ?? null, spaceChosen: space !== null },
  }
}
