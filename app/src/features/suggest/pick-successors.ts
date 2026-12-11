import type { StoredItem } from '../../platform/db/items-port'
import { suggestionsPerItem } from '../../platform/db/suggestions'
import type { Suggestion } from '../../platform/db/suggestions-port'
import { refusalFor, type SuccessorChecks } from './successor-checks'

export const checkedPerItem = 12

export const pickSuccessors = async (
  checks: SuccessorChecks,
  item: StoredItem,
  ranked: Suggestion[],
): Promise<Suggestion[]> => {
  const picked: Suggestion[] = []
  for (const candidate of ranked.slice(0, checkedPerItem)) {
    if (picked.length === suggestionsPerItem) break
    if ((await refusalFor(checks, item, candidate.accountId)) === null) picked.push(candidate)
  }
  return picked
}
