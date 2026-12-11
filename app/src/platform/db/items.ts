import type { ItemRow, ItemsPort, StoredItem } from './items-port'
import type { SqlPort, SqlRow } from './sql-port'
import { sqlText } from './sql-text'

export const itemPageSize = 100
const kindLimit = 200

const limits = { refId: 255, title: 512, url: 1024 }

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

const toItem = (row: SqlRow): StoredItem => ({
  id: sqlText(row['id']),
  itemType: row['item_type'] as StoredItem['itemType'],
  product: row['product'] as StoredItem['product'],
  mode: row['mode'] as StoredItem['mode'],
  refId: sqlText(row['ref_id']),
  title: sqlText(row['title']),
  url: row['url'] === null ? null : sqlText(row['url']),
  context: JSON.parse(sqlText(row['context_json'])) as StoredItem['context'],
})

export const itemsIn = (sql: SqlPort): ItemsPort => ({
  save: async (handoverId, foundAs, items) => {
    if (items.length === 0) return
    await sql.change(
      `INSERT INTO item
         (handover_id, item_type, product, ref_id, title, url, context_json, mode, found_as)
       VALUES ${items.map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?)').join(', ')}
       ON DUPLICATE KEY UPDATE title = VALUES(title), url = VALUES(url),
         context_json = VALUES(context_json), updated_at = CURRENT_TIMESTAMP(3)`,
      items.flatMap((item) => valuesOf(handoverId, foundAs, item)),
    )
  },
  count: async (handoverId) =>
    (
      await sql.select(
        `SELECT product, item_type, mode, COUNT(*) AS found FROM item WHERE handover_id = ?
         GROUP BY product, item_type, mode ORDER BY product, item_type, mode LIMIT ${kindLimit}`,
        [handoverId],
      )
    ).map((row) => ({
      product: row['product'] as StoredItem['product'],
      itemType: row['item_type'] as StoredItem['itemType'],
      mode: row['mode'] as StoredItem['mode'],
      count: Number(row['found']),
    })),
  list: async (handoverId, product, after) =>
    (
      await sql.select(
        `SELECT id, item_type, product, mode, ref_id, title, url, context_json FROM item
         WHERE handover_id = ? AND product = ?
           AND (item_type > ? OR (item_type = ? AND id > CAST(? AS SIGNED)))
         ORDER BY item_type, id LIMIT ${itemPageSize}`,
        [handoverId, product, after?.itemType ?? '', after?.itemType ?? '', after?.id ?? '0'],
      )
    ).map(toItem),
})
