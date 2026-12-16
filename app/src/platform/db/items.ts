import type {
  ChosenItem,
  InheritedItem,
  ItemRef,
  ItemRow,
  ItemsPort,
  ItemTally,
  PendingLog,
  StoredItem,
  SuccessorCount,
} from './items-port'
import type { SqlPort, SqlRow, SqlValue } from './sql-port'
import { sqlText } from './sql-text'

export const itemPageSize = 100
const kindLimit = 200
const tallyLimit = 200
export const successorPageSize = 50
export const pendingLogLimit = 100

const limits = { refId: 255, title: 512, url: 1024, note: 1000 }

const clip = (value: string, length: number) => value.slice(0, length)

const valuesOf = (handoverId: string, foundAs: string, item: ItemRow) => [
  handoverId,
  item.itemType,
  item.product,
  clip(item.refId, limits.refId),
  clip(item.title, limits.title),
  item.url === null ? null : clip(item.url, limits.url),
  JSON.stringify(item.context),
  item.mode,
  foundAs,
]

const columns = `id, item_type, product, mode, ref_id, title, url, context_json,
  included, chosen_account_id, chosen_by, note, status, error_code`

const textOrNull = (value: unknown) =>
  value === null || value === undefined ? null : sqlText(value)

const toItem = (row: SqlRow): StoredItem => ({
  id: sqlText(row['id']),
  itemType: row['item_type'] as StoredItem['itemType'],
  product: row['product'] as StoredItem['product'],
  mode: row['mode'] as StoredItem['mode'],
  refId: sqlText(row['ref_id']),
  title: sqlText(row['title']),
  url: textOrNull(row['url']),
  context: JSON.parse(sqlText(row['context_json'])) as StoredItem['context'],
  included: Number(row['included']) === 1,
  successor: textOrNull(row['chosen_account_id']),
  chosenBy: textOrNull(row['chosen_by']) as StoredItem['chosenBy'],
  note: textOrNull(row['note']),
  status: row['status'] as StoredItem['status'],
  reason: textOrNull(row['error_code']) as StoredItem['reason'],
})

const placeholders = (count: number, each: string) =>
  Array.from({ length: count }, () => each).join(', ')

// Ids are bound as text. Casting keeps each comparison on integers: MySQL compares a BIGINT
// with text as doubles, which cannot hold every digit of an AUTO_RANDOM id.
const id = 'CAST(? AS SIGNED)'

const oneItem = `handover_id = ${id} AND id = ${id}`

const handedOver = `handover_id = ${id} AND included = 1 AND mode = 'auto'
             AND chosen_account_id IS NOT NULL`

const clearedRefusal = "error_code = IF(status = 'planned', NULL, error_code)"

// Binds the caller's role: an admin sees every row, a preparer only the rows found as one.
const seen = "(? = 'admin' OR found_as = 'preparer')"

const literalLimit = (limit: number) => Math.max(1, Math.trunc(limit))

export const itemsIn = (sql: SqlPort): ItemsPort => {
  const change = async (set: string, handoverId: string, itemId: string, values: SqlValue[]) => {
    await sql.change(
      `UPDATE item SET ${set}, updated_at = CURRENT_TIMESTAMP(3) WHERE ${oneItem} LIMIT 1`,
      [...values, handoverId, itemId],
    )
  }

  return {
    save: async (handoverId, foundAs, items) => {
      if (items.length === 0) return
      await sql.change(
        `INSERT INTO item
           (handover_id, item_type, product, ref_id, title, url, context_json, mode, found_as)
         VALUES ${placeholders(items.length, '(?, ?, ?, ?, ?, ?, ?, ?, ?)')}
         ON DUPLICATE KEY UPDATE title = VALUES(title), url = VALUES(url),
           context_json = VALUES(context_json), mode = VALUES(mode),
           found_as = IF(VALUES(found_as) = 'preparer', 'preparer', found_as),
           updated_at = CURRENT_TIMESTAMP(3)`,
        items.flatMap((item) => valuesOf(handoverId, foundAs, item)),
      )
    },
    count: async (handoverId, seenBy) =>
      (
        await sql.select(
          `SELECT product, item_type, mode, COUNT(*) AS found FROM item
           WHERE handover_id = ? AND ${seen}
           GROUP BY product, item_type, mode ORDER BY product, item_type, mode LIMIT ${kindLimit}`,
          [handoverId, seenBy],
        )
      ).map((row) => ({
        product: row['product'] as StoredItem['product'],
        itemType: row['item_type'] as StoredItem['itemType'],
        mode: row['mode'] as StoredItem['mode'],
        count: Number(row['found']),
      })),
    list: async (handoverId, product, after, seenBy) =>
      (
        await sql.select(
          `SELECT ${columns} FROM item
           WHERE handover_id = ? AND product = ? AND ${seen}
             AND (item_type > ? OR (item_type = ? AND id > CAST(? AS SIGNED)))
           ORDER BY item_type, id LIMIT ${itemPageSize}`,
          [
            handoverId,
            product,
            seenBy,
            after?.itemType ?? '',
            after?.itemType ?? '',
            after?.id ?? '0',
          ],
        )
      ).map(toItem),
    get: async (handoverId, itemId, seenBy) => {
      const [row] = await sql.select(
        `SELECT ${columns} FROM item WHERE ${oneItem} AND ${seen} LIMIT 1`,
        [handoverId, itemId, seenBy],
      )
      return row && toItem(row)
    },
    known: async (handoverId, refs) => {
      if (refs.length === 0) return []
      return (
        await sql.select(
          `SELECT item_type, ref_id FROM item
           WHERE handover_id = ${id} AND (item_type, ref_id) IN (${placeholders(refs.length, '(?, ?)')})
           LIMIT ${refs.length}`,
          [handoverId, ...refs.flatMap((ref) => [ref.itemType, clip(ref.refId, limits.refId)])],
        )
      ).map((row): ItemRef => ({
        itemType: row['item_type'] as ItemRef['itemType'],
        refId: sqlText(row['ref_id']),
      }))
    },
    suggest: async (handoverId, itemId, successor) => {
      await sql.change(
        `UPDATE item SET chosen_account_id = ?, chosen_by = IF(? IS NULL, NULL, 'suggestion'),
           ${clearedRefusal}, updated_at = CURRENT_TIMESTAMP(3)
         WHERE ${oneItem} AND (chosen_by IS NULL OR chosen_by = 'suggestion') LIMIT 1`,
        [successor, successor, handoverId, itemId],
      )
    },
    choose: (handoverId, itemId, successor) =>
      change(`chosen_account_id = ?, chosen_by = 'person', ${clearedRefusal}`, handoverId, itemId, [
        successor,
      ]),
    chooseForAll: (handoverId, successor, itemTypes, onlyUnchosen, seenBy) =>
      itemTypes.length === 0
        ? Promise.resolve(0)
        : sql.change(
            `UPDATE item SET chosen_account_id = ?, chosen_by = 'default', ${clearedRefusal},
               updated_at = CURRENT_TIMESTAMP(3)
             WHERE handover_id = ${id} AND included = 1 AND status <> 'applied' AND ${seen}
               AND item_type IN (${placeholders(itemTypes.length, '?')})
               ${onlyUnchosen ? 'AND chosen_account_id IS NULL' : ''}`,
            [successor, handoverId, seenBy, ...itemTypes],
          ),
    include: (handoverId, itemId, included) =>
      change('included = ?', handoverId, itemId, [included]),
    includeMany: async (handoverId, itemIds, included) => {
      if (itemIds.length === 0) return
      await sql.change(
        `UPDATE item SET included = ?, updated_at = CURRENT_TIMESTAMP(3)
         WHERE handover_id = ${id} AND id IN (${placeholders(itemIds.length, id)})
         LIMIT ${itemIds.length}`,
        [included, handoverId, ...itemIds],
      )
    },
    note: (handoverId, itemId, note) =>
      change('note = ?', handoverId, itemId, [note === null ? null : clip(note, limits.note)]),
    flag: async (handoverId, itemId, status, reason) => {
      await sql.change(
        `UPDATE item SET status = ?, error_code = ?, updated_at = CURRENT_TIMESTAMP(3)
         WHERE ${oneItem} AND status <> 'applied' LIMIT 1`,
        [status, reason, handoverId, itemId],
      )
    },
    pending: async (handoverId, itemType, limit) =>
      (
        await sql.select(
          `SELECT ${columns} FROM item
           WHERE handover_id = ${id} AND status = 'planned' AND included = 1 AND mode = 'auto'
             AND chosen_account_id IS NOT NULL AND item_type = ?
           ORDER BY id LIMIT ${literalLimit(limit)}`,
          [handoverId, itemType],
        )
      ).map(toItem) as ChosenItem[],
    record: async (handoverId, itemId, { status, reason, previousOwner }, log) =>
      (await sql.change(
        `UPDATE item SET status = ?, error_code = ?,
           previous_owner = COALESCE(?, previous_owner),
           attempts = attempts + 1, pending_log_json = ?,
           applied_at = IF(? = 'applied', CURRENT_TIMESTAMP(3), applied_at),
           updated_at = CURRENT_TIMESTAMP(3)
         WHERE ${oneItem} AND status = 'planned' AND pending_log_json IS NULL LIMIT 1`,
        [status, reason, previousOwner, JSON.stringify(log), status, handoverId, itemId],
      )) > 0,
    pendingLogs: async (handoverId) =>
      (
        await sql.select(
          `SELECT pending_log_json FROM item
           WHERE handover_id = ${id} AND pending_log_json IS NOT NULL
           ORDER BY id LIMIT ${pendingLogLimit}`,
          [handoverId],
        )
      ).map((row) => JSON.parse(sqlText(row['pending_log_json'])) as PendingLog),
    acknowledgeLog: async (handoverId, itemId, key) => {
      await sql.change(
        `UPDATE item SET pending_log_json = NULL
         WHERE ${oneItem} AND JSON_UNQUOTE(JSON_EXTRACT(pending_log_json, '$.key')) = ? LIMIT 1`,
        [handoverId, itemId, key],
      )
    },
    retryFailed: (handoverId) =>
      sql.change(
        `UPDATE item SET status = 'planned', error_code = NULL, updated_at = CURRENT_TIMESTAMP(3)
         WHERE handover_id = ${id} AND status = 'failed'`,
        [handoverId],
      ),
    forgetPreparerFinds: (handoverId) =>
      sql.change(
        `UPDATE item SET found_as = 'admin', updated_at = CURRENT_TIMESTAMP(3)
         WHERE handover_id = ${id} AND found_as = 'preparer'`,
        [handoverId],
      ),
    tally: async (handoverId, seenBy) =>
      (
        await sql.select(
          `SELECT mode, included, status, chosen_account_id IS NOT NULL AS chosen,
             error_code IS NOT NULL AS flagged, COUNT(*) AS found
           FROM item WHERE handover_id = ${id} AND ${seen}
           GROUP BY mode, included, status, chosen, flagged
           ORDER BY mode, included, status, chosen, flagged LIMIT ${tallyLimit}`,
          [handoverId, seenBy],
        )
      ).map((row): ItemTally => ({
        mode: row['mode'] as ItemTally['mode'],
        included: Number(row['included']) === 1,
        status: row['status'] as ItemTally['status'],
        chosen: Number(row['chosen']) === 1,
        flagged: Number(row['flagged']) === 1,
        count: Number(row['found']),
      })),
    successors: async (handoverId, seenBy, after) =>
      (
        await sql.select(
          `SELECT chosen_account_id, COUNT(*) AS found FROM item
           WHERE ${handedOver} AND ${seen}
           GROUP BY chosen_account_id
           HAVING found < CAST(? AS SIGNED)
             OR (found = CAST(? AS SIGNED) AND chosen_account_id > ?)
           ORDER BY found DESC, chosen_account_id LIMIT ${successorPageSize}`,
          [
            handoverId,
            seenBy,
            String(after?.count ?? Number.MAX_SAFE_INTEGER),
            String(after?.count ?? Number.MAX_SAFE_INTEGER),
            after?.accountId ?? '',
          ],
        )
      ).map((row): SuccessorCount => ({
        accountId: sqlText(row['chosen_account_id']),
        count: Number(row['found']),
      })),
    countSuccessors: async (handoverId, seenBy) => {
      const [row] = await sql.select(
        `SELECT COUNT(DISTINCT chosen_account_id) AS found FROM item
         WHERE ${handedOver} AND ${seen} LIMIT 1`,
        [handoverId, seenBy],
      )
      return Number(row?.['found'] ?? 0)
    },
    forSuccessor: async (handoverId, accountId, limit) =>
      (
        await sql.select(
          `SELECT ${columns} FROM item
           WHERE chosen_account_id = ? AND handover_id = ${id} AND included = 1 AND mode = 'auto'
           ORDER BY item_type, id LIMIT ${literalLimit(limit)}`,
          [accountId, handoverId],
        )
      ).map(toItem),
    checklist: async (handoverId, limit) =>
      (
        await sql.select(
          `SELECT ${columns} FROM item
           WHERE handover_id = ${id} AND included = 1
             AND (mode = 'manual' OR status IN ('not_visible', 'archived', 'not_allowed', 'failed'))
           ORDER BY item_type, id LIMIT ${literalLimit(limit)}`,
          [handoverId],
        )
      ).map(toItem),
    titled: async (handoverId, titles, seenBy, limit) =>
      titles.length === 0
        ? []
        : (
            await sql.select(
              `SELECT ${columns} FROM item
               WHERE handover_id = ${id} AND title IN (${titles.map(() => '?').join(', ')})
                 AND ${seen}
               ORDER BY id LIMIT ${literalLimit(limit)}`,
              [handoverId, ...titles.map((title) => clip(title, limits.title)), seenBy],
            )
          ).map(toItem),
    inheritedBy: async (accountId, limit) =>
      (
        await sql.select(
          `SELECT ${columns}, handover_id FROM item
           WHERE chosen_account_id = ? AND status = 'applied'
           ORDER BY applied_at DESC, id DESC LIMIT ${literalLimit(limit)}`,
          [accountId],
        )
      ).map((row): InheritedItem => ({ ...toItem(row), handoverId: sqlText(row['handover_id']) })),
  }
}
