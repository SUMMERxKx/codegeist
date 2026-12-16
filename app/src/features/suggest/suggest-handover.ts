import { holdPlanForSlice } from '../../platform/steps/hold-plan'
import type { Handover } from '../../platform/db/handovers-port'
import type { ItemCount, StoredItem } from '../../platform/db/items-port'
import { itemPageSize } from '../../platform/db/items'
import type { Suggestion } from '../../platform/db/suggestions-port'
import { runSlice, type StepJob } from '../../platform/steps/run-slice'
import { AppError } from '../../shared/errors'
import type { Caller } from '../../shared/pipeline'
import type { Role } from '../../shared/role'
import type { Step } from '../../shared/step'
import { handoverFor } from '../handover/handover-for'
import type { HandoverRef } from '../handover/handover-ref'
import { products } from '../item-types/item-kinds'
import { gatherEvidence } from './gather-evidence'
import { lookupsFor, type Lookups } from './lookups'
import { pickSuccessors } from './pick-successors'
import { rankCandidates } from './rank-candidates'
import { reasons } from './reasons'
import { refusalFor } from './successor-checks'
import {
  freshSuggestCursor,
  readSuggestCursor,
  suggestStepKey,
  type SuggestCursor,
  type SuggestStage,
} from './suggest-cursor'
import type { SuggestPorts } from './suggest-ports'
import { takesSuccessor } from './takes-successor'
import { readTeams, teammatesIn } from './team-evidence'

type Context = { ports: SuggestPorts; handover: Handover; seenBy: Role; lookups: Lookups }

type Stage = (
  context: Context,
  cursor: SuggestCursor,
  keepGoing: () => boolean,
  save: (cursor: SuggestCursor) => void,
) => Promise<void>

export const successorsToSuggest = (counts: ItemCount[]): number =>
  counts
    .filter(({ itemType }) => takesSuccessor[itemType])
    .reduce((sum, { count }) => sum + count, 0)

const placeOf = ({ itemType, id }: StoredItem) => ({ itemType, id })

const nextProduct = (cursor: SuggestCursor, then: SuggestStage): SuggestCursor => {
  const next = products[products.indexOf(cursor.product) + 1]
  return next === undefined
    ? { ...cursor, stage: then, product: 'jira', after: null }
    : { ...cursor, product: next, after: null }
}

const checksFor = ({ ports, handover, lookups }: Context) => ({
  ports,
  lookups,
  leaver: handover.leaverAccountId,
})

const suggestionsFor = async (
  context: Context,
  cursor: SuggestCursor,
  item: StoredItem,
): Promise<Suggestion[]> => {
  const evidence = await gatherEvidence(
    { ports: context.ports, lookups: context.lookups, teammates: teammatesIn(cursor.team) },
    item,
  )
  return pickSuccessors(checksFor(context), item, rankCandidates(evidence))
}

const suggest = async ({ ports, handover }: Context, item: StoredItem, ranked: Suggestion[]) => {
  await ports.suggestions.replace(handover.id, item.id, ranked)
  await ports.items.suggest(handover.id, item.id, ranked[0]?.accountId ?? null)
}

const firstEligible = async (context: Context, item: StoredItem, people: string[]) => {
  for (const accountId of people) {
    if ((await refusalFor(checksFor(context), item, accountId)) === null) return accountId
  }
  return undefined
}

const readTeam: Stage = async ({ ports, handover }, cursor, _keepGoing, save) => {
  const team =
    cursor.team.state === 'reading'
      ? await readTeams(ports.graph, handover.leaverAccountId, cursor.team)
      : cursor.team
  save({ ...cursor, team, stage: team.state === 'reading' ? 'team' : 'evidence' })
}

const scoreItems: Stage = async (context, cursor, keepGoing, save) => {
  const { ports, handover } = context
  const items = await ports.items.list(handover.id, cursor.product, cursor.after, context.seenBy)
  let at = cursor
  for (const item of items) {
    if (at !== cursor && !keepGoing()) return
    const scored = takesSuccessor[item.itemType]
    if (scored) await suggest(context, item, await suggestionsFor(context, at, item))
    at = { ...at, after: placeOf(item), scored: at.scored + (scored ? 1 : 0) }
    save(at)
  }
  if (items.length < itemPageSize) save(nextProduct(at, 'fallback'))
}

const fillGaps: Stage = async (context, cursor, keepGoing, save) => {
  const { ports, handover } = context
  const defaults = cursor.defaults ?? (await ports.suggestions.leaders(handover.id))
  if (defaults.length === 0) {
    save({ ...cursor, defaults, stage: 'done' })
    return
  }
  const items = await ports.items.list(handover.id, cursor.product, cursor.after, context.seenBy)
  const suggested = await ports.suggestions.listFor(
    handover.id,
    items.filter(({ itemType }) => takesSuccessor[itemType]).map(({ id }) => id),
  )
  const start = { ...cursor, defaults }
  let at = start
  for (const item of items) {
    if (at !== start && !keepGoing()) return
    if (takesSuccessor[item.itemType] && suggested[item.id] === undefined) {
      const fallback = await firstEligible(context, item, defaults)
      if (fallback !== undefined) {
        await suggest(context, item, [
          { accountId: fallback, score: 0, reasons: [reasons.defaultSuccessor] },
        ])
      }
    }
    at = { ...at, after: placeOf(item) }
    save(at)
  }
  if (items.length < itemPageSize) save(nextProduct(at, 'done'))
}

const stages: Record<Exclude<SuggestStage, 'done'>, Stage> = {
  team: readTeam,
  evidence: scoreItems,
  fallback: fillGaps,
}

export const suggestJob = (
  ports: SuggestPorts,
  handover: Handover,
  seenBy: Role,
): StepJob<SuggestCursor> => ({
  key: suggestStepKey(handover.id),
  begin: (saved) => Promise.resolve(readSuggestCursor(saved?.cursor) ?? freshSuggestCursor()),
  slice: async (cursor, hasTime) => {
    const context = {
      ports,
      handover,
      seenBy,
      lookups: lookupsFor(ports, handover.leaverAccountId),
    }
    const progress = { cursor, moved: false }
    const save = (next: SuggestCursor) => {
      progress.cursor = next
      progress.moved = true
    }
    const keepGoing = () => !progress.moved || hasTime()
    try {
      for (let { stage } = progress.cursor; stage !== 'done' && keepGoing();) {
        await stages[stage](context, progress.cursor, keepGoing, save)
        stage = progress.cursor.stage
      }
    } catch (error) {
      if (!progress.moved || !(error instanceof AppError)) throw error
    }
    const total = successorsToSuggest(await ports.items.count(handover.id, seenBy))
    return {
      cursor: progress.cursor,
      done: Math.min(progress.cursor.scored, total),
      total,
      finished: progress.cursor.stage === 'done',
    }
  },
})

export const suggestHandover = async (
  ports: SuggestPorts,
  caller: Caller,
  { handoverId }: HandoverRef,
): Promise<Step> =>
  holdPlanForSlice(ports, handoverId, async () => {
    const handover = await handoverFor(ports.handovers, caller, handoverId)
    if (handover.status !== 'preparing') throw new AppError('INVALID_INPUT')
    return runSlice(ports, suggestJob(ports, handover, caller.role))
  })
