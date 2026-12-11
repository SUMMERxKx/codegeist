import type { ItemPlace, Product } from '../../platform/db/items-port'
import type { StepKey } from '../../platform/db/step-states-port'
import { startReadingTeams, type TeamEvidence } from './team-evidence'

export type SuggestStage = 'team' | 'evidence' | 'fallback' | 'done'

export type SuggestCursor = {
  version: 1
  stage: SuggestStage
  team: TeamEvidence
  product: Product
  after: ItemPlace | null
  scored: number
  defaults: string[] | null
}

export const suggestStepKey = (handoverId: string): StepKey => ({
  handoverId,
  phase: 'suggest',
  step: 'suggest',
})

export const freshSuggestCursor = (): SuggestCursor => ({
  version: 1,
  stage: 'team',
  team: startReadingTeams(),
  product: 'jira',
  after: null,
  scored: 0,
  defaults: null,
})

export const readSuggestCursor = (saved: unknown): SuggestCursor | undefined => {
  const cursor = saved as Partial<SuggestCursor> | null | undefined
  return cursor?.version === 1 && typeof cursor.stage === 'string'
    ? (cursor as SuggestCursor)
    : undefined
}
