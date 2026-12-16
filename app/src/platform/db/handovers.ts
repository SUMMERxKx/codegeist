import { AppError } from '../../shared/errors'
import type { Handover, HandoverPage, HandoversPort, NewHandover } from './handovers-port'
import type { SqlPort, SqlRow } from './sql-port'
import { sqlText } from './sql-text'

export const recentLimit = 50
const numberAttempts = 5

const columns =
  'id, number, leaver_account_id, leaver_name, prepared_by, status, default_successor, request_key'

const toPage = (row: SqlRow): HandoverPage => ({
  pageId: sqlText(row['page_id']),
  url: row['page_url'] === null ? null : sqlText(row['page_url']),
  spaceId: sqlText(row['page_space_id']),
})

const toHandover = (row: SqlRow): Handover => ({
  id: sqlText(row['id']),
  number: Number(row['number']),
  leaverAccountId: sqlText(row['leaver_account_id']),
  leaverName: row['leaver_name'] === null ? null : sqlText(row['leaver_name']),
  preparedBy: sqlText(row['prepared_by']),
  status: row['status'] as Handover['status'],
  defaultSuccessor: row['default_successor'] === null ? null : sqlText(row['default_successor']),
  requestKey: row['request_key'] === null ? null : sqlText(row['request_key']),
})

const closedStatuses = "'done', 'cancelled'"

export const handoversIn = (sql: SqlPort): HandoversPort => {
  const openFor = async (leaverAccountId: string) => {
    const [row] = await sql.select(
      `SELECT ${columns} FROM handover
       WHERE open_leaver_account_id = ? AND status NOT IN (${closedStatuses}) LIMIT 1`,
      [leaverAccountId],
    )
    return row && toHandover(row)
  }

  const lastNumber = async () => {
    const [row] = await sql.select('SELECT MAX(number) AS highest FROM handover LIMIT 1', [])
    return Number(row?.['highest'] ?? 0)
  }

  // The unique open_leaver_account_id keeps one open handover per leaver, and the unique
  // number keeps numbers apart. INSERT IGNORE lets either refuse the row; the next pass
  // then finds the leaver's open handover or tries the next number.
  const insert = (handover: NewHandover, number: number) =>
    sql.change(
      `INSERT IGNORE INTO handover
         (number, leaver_account_id, leaver_name, started_by, prepared_by, source, request_key,
          status, open_leaver_account_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'scanning', ?)`,
      [
        number,
        handover.leaverAccountId,
        handover.leaverName,
        handover.startedBy,
        handover.startedBy,
        handover.source,
        handover.requestKey,
        handover.leaverAccountId,
      ],
    )

  // Version 4.3.0 finished handovers without emptying the column, so a closed one that still
  // holds its leaver lets go here, before the leaver's next handover is inserted.
  const letGo = (leaverAccountId: string) =>
    sql.change(
      `UPDATE handover SET open_leaver_account_id = NULL
       WHERE open_leaver_account_id = ? AND status IN (${closedStatuses}) LIMIT 1`,
      [leaverAccountId],
    )

  return {
    start: async (handover) => {
      for (let attempt = 0; attempt < numberAttempts; attempt += 1) {
        const open = await openFor(handover.leaverAccountId)
        if (open) return { handover: open, created: false }
        await letGo(handover.leaverAccountId)
        const inserted = await insert(handover, (await lastNumber()) + 1)
        const after = inserted > 0 && (await openFor(handover.leaverAccountId))
        if (after) return { handover: after, created: true }
      }
      throw new AppError('UNKNOWN')
    },
    get: async (id) => {
      const [row] = await sql.select(`SELECT ${columns} FROM handover WHERE id = ? LIMIT 1`, [id])
      return row && toHandover(row)
    },
    latestForRequest: async (requestKey) => {
      const [row] = await sql.select(
        `SELECT ${columns} FROM handover WHERE request_key = ? ORDER BY number DESC LIMIT 1`,
        [requestKey],
      )
      return row && toHandover(row)
    },
    byNumber: async (number) => {
      const [row] = await sql.select(`SELECT ${columns} FROM handover WHERE number = ? LIMIT 1`, [
        number,
      ])
      return row && toHandover(row)
    },
    latestForLeaver: async (leaverAccountId) => {
      const [row] = await sql.select(
        `SELECT ${columns} FROM handover WHERE leaver_account_id = ?
         ORDER BY number DESC LIMIT 1`,
        [leaverAccountId],
      )
      return row && toHandover(row)
    },
    linkRequest: async (id, requestKey) =>
      (await sql.change(
        `UPDATE handover SET request_key = ?, updated_at = CURRENT_TIMESTAMP(3),
           last_activity_at = CURRENT_TIMESTAMP(3)
         WHERE id = CAST(? AS SIGNED) AND request_key IS NULL LIMIT 1`,
        [requestKey, id],
      )) > 0,
    listOpen: async (preparedBy) => {
      const rows = await sql.select(
        `SELECT ${columns},
        (SELECT COUNT(*) FROM item WHERE item.handover_id = handover.id) AS items
        FROM handover WHERE (? IS NULL OR prepared_by = ?) AND status NOT IN (${closedStatuses})
        ORDER BY updated_at DESC, id DESC LIMIT ${recentLimit + 1}`,
        [preparedBy, preparedBy],
      )
      return {
        handovers: rows
          .slice(0, recentLimit)
          .map((row) => ({ ...toHandover(row), items: Number(row['items']) })),
        more: rows.length > recentLimit,
      }
    },
    listRecent: async (preparedBy) =>
      (
        await sql.select(
          `SELECT ${columns},
             (SELECT COUNT(*) FROM item WHERE item.handover_id = handover.id) AS items
           FROM handover WHERE (? IS NULL OR prepared_by = ?)
           ORDER BY updated_at DESC, id DESC LIMIT ${recentLimit}`,
          [preparedBy, preparedBy],
        )
      ).map((row) => ({ ...toHandover(row), items: Number(row['items']) })),
    move: async (id, from, to) =>
      (await sql.change(
        `UPDATE handover SET status = ?, updated_at = CURRENT_TIMESTAMP(3),
           last_activity_at = CURRENT_TIMESTAMP(3)
         WHERE id = CAST(? AS SIGNED) AND status = ? LIMIT 1`,
        [to, id, from],
      )) > 0,
    close: async (id, from, to) =>
      (await sql.change(
        `UPDATE handover SET status = ?, open_leaver_account_id = NULL,
           closed_at = CURRENT_TIMESTAMP(3), updated_at = CURRENT_TIMESTAMP(3),
           last_activity_at = CURRENT_TIMESTAMP(3)
         WHERE id = CAST(? AS SIGNED) AND status = ? LIMIT 1`,
        [to, id, from],
      )) > 0,
    setDefaultSuccessor: async (id, accountId) => {
      await sql.change(
        `UPDATE handover SET default_successor = ?, updated_at = CURRENT_TIMESTAMP(3),
           last_activity_at = CURRENT_TIMESTAMP(3)
         WHERE id = CAST(? AS SIGNED) LIMIT 1`,
        [accountId, id],
      )
    },
    setPreparer: async (id, status, preparedBy) =>
      (await sql.change(
        `UPDATE handover SET prepared_by = ?, updated_at = CURRENT_TIMESTAMP(3),
           last_activity_at = CURRENT_TIMESTAMP(3)
         WHERE id = CAST(? AS SIGNED) AND status = ? LIMIT 1`,
        [preparedBy, id, status],
      )) > 0,
    isLeaving: async (accountId) => (await openFor(accountId)) !== undefined,
    pageOf: async (id) => {
      const [row] = await sql.select(
        `SELECT page_id, page_url, page_space_id FROM handover
         WHERE id = CAST(? AS SIGNED) AND page_id IS NOT NULL LIMIT 1`,
        [id],
      )
      return row && toPage(row)
    },
    savePage: async (id, page) => {
      await sql.change(
        `UPDATE handover SET page_id = ?, page_url = ?, page_space_id = ?,
           updated_at = CURRENT_TIMESTAMP(3), last_activity_at = CURRENT_TIMESTAMP(3)
         WHERE id = CAST(? AS SIGNED) LIMIT 1`,
        [page.pageId, page.url, page.spaceId, id],
      )
    },
  }
}
