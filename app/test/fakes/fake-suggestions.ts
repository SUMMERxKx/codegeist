import type {
  Suggestion,
  SuggestionsByItem,
  SuggestionsPort,
} from '../../src/platform/db/suggestions-port'
import { failureQueue, type FailureQueue } from './failures'

export type FakeSuggestionRow = Suggestion & { handoverId: string; itemId: string; rank: number }

export type FakeSuggestions = SuggestionsPort &
  FailureQueue<keyof SuggestionsPort> & { state: { rows: FakeSuggestionRow[] } }

const asSuggestion = ({ accountId, score, reasons }: FakeSuggestionRow): Suggestion => ({
  accountId,
  score,
  reasons: structuredClone(reasons),
})

export const fakeSuggestions = (): FakeSuggestions => {
  const state = { rows: [] as FakeSuggestionRow[] }
  const failures = failureQueue<keyof SuggestionsPort>()
  return {
    state,
    failNext: failures.failNext,
    replace: (handoverId, itemId, ranked) =>
      failures.answer('replace', () => {
        state.rows = state.rows.filter(
          (row) => !(row.handoverId === handoverId && row.itemId === itemId),
        )
        state.rows.push(
          ...ranked.slice(0, 3).map((suggestion, index) => ({
            ...structuredClone(suggestion),
            handoverId,
            itemId,
            rank: index + 1,
          })),
        )
      }),
    listFor: (handoverId, itemIds) =>
      failures.answer('listFor', () => {
        const byItem: SuggestionsByItem = {}
        for (const row of [...state.rows].sort((a, b) => a.rank - b.rank)) {
          if (row.handoverId !== handoverId || !itemIds.includes(row.itemId)) continue
          byItem[row.itemId] = [...(byItem[row.itemId] ?? []), asSuggestion(row)]
        }
        return byItem
      }),
    leaders: (handoverId) =>
      failures.answer('leaders', () => {
        const points = new Map<string, number>()
        for (const row of state.rows) {
          if (row.handoverId !== handoverId || row.score <= 0) continue
          points.set(row.accountId, (points.get(row.accountId) ?? 0) + row.score)
        }
        return [...points.entries()]
          .sort(([a, x], [b, y]) => y - x || (a < b ? -1 : 1))
          .slice(0, 5)
          .map(([accountId]) => accountId)
      }),
  }
}
