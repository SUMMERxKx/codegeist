import type { Reason, Suggestion, SuggestionsByItem, SuggestionsPort } from './suggestions-port'
import type { SqlPort, SqlRow } from './sql-port'
import { sqlText } from './sql-text'

export const suggestionsPerItem = 3
export const leaderLimit = 5

const placeholders = (count: number, each: string) => Array.from({ length: count }, () => each)

const toSuggestion = (row: SqlRow): Suggestion => ({
  accountId: sqlText(row['candidate_account_id']),
  score: Number(row['score']),
  reasons: JSON.parse(sqlText(row['reasons_json'])) as Reason[],
})

const grouped = (rows: SqlRow[]): SuggestionsByItem => {
  const byItem: SuggestionsByItem = {}
  for (const row of rows) {
    const itemId = sqlText(row['item_id'])
    byItem[itemId] = [...(byItem[itemId] ?? []), toSuggestion(row)]
  }
  return byItem
}

// Ids are bound as text. Casting keeps each comparison on integers: MySQL compares a BIGINT
// with text as doubles, which cannot hold every digit of an AUTO_RANDOM id.
const id = 'CAST(? AS SIGNED)'

export const suggestionsIn = (sql: SqlPort): SuggestionsPort => ({
  replace: async (handoverId, itemId, ranked) => {
    await sql.change(`DELETE FROM suggestion WHERE item_id = ${id} AND handover_id = ${id}`, [
      itemId,
      handoverId,
    ])
    const kept = ranked.slice(0, suggestionsPerItem)
    if (kept.length === 0) return
    await sql.change(
      `INSERT INTO suggestion
         (item_id, handover_id, candidate_account_id, suggestion_rank, score, reasons_json)
       VALUES ${placeholders(kept.length, `(${id}, ${id}, ?, ?, ?, ?)`).join(', ')}`,
      kept.flatMap((suggestion, index) => [
        itemId,
        handoverId,
        suggestion.accountId,
        index + 1,
        suggestion.score,
        JSON.stringify(suggestion.reasons),
      ]),
    )
  },
  listFor: async (handoverId, ids) => {
    if (ids.length === 0) return {}
    return grouped(
      await sql.select(
        `SELECT item_id, candidate_account_id, score, reasons_json FROM suggestion
         WHERE handover_id = ${id}
           AND item_id IN (${placeholders(ids.length, id).join(', ')})
         ORDER BY item_id, suggestion_rank LIMIT ${ids.length * suggestionsPerItem}`,
        [handoverId, ...ids],
      ),
    )
  },
  leaders: async (handoverId) =>
    (
      await sql.select(
        `SELECT candidate_account_id, SUM(score) AS points FROM suggestion
         WHERE handover_id = ${id} AND score > 0
         GROUP BY candidate_account_id
         ORDER BY points DESC, candidate_account_id LIMIT ${leaderLimit}`,
        [handoverId],
      )
    ).map((row) => sqlText(row['candidate_account_id'])),
})
