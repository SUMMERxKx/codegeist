import type { Reason, Suggestion } from '../../platform/db/suggestions-port'

export type Evidence = Map<string, Reason[]>

const scoreOf = (reasons: Reason[]) => reasons.reduce((sum, reason) => sum + reason.points, 0)

const byStrength = (a: Suggestion, b: Suggestion) =>
  b.score - a.score || b.reasons.length - a.reasons.length || (a.accountId < b.accountId ? -1 : 1)

export const rankCandidates = (evidence: Evidence): Suggestion[] =>
  [...evidence.entries()]
    .map(([accountId, reasons]) => ({
      accountId,
      score: scoreOf(reasons),
      reasons: [...reasons].sort((a, b) => b.points - a.points),
    }))
    .sort(byStrength)
