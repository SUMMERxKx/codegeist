import type { ClosedStatus, SampleRecord, SampleRecordsPort } from './sample-records-port'
import { sampleItemKinds } from './sample-item-kinds'
import type { SqlPort, SqlRow } from './sql-port'
import { sqlText } from './sql-text'
import { sqlTime } from './sql-time'

const activeLimit = 100

const recordedStatuses = "'created', 'kept', 'removed', 'not_visible'"

// One branch per kind joins only two tables, so INL_JOIN(item) leaves sample as the one outer side
// and each recorded row finds its item by the whole unique key (handover_id, item_type, ref_id).
// Left to itself, TiDB reads every item of the handover, even on a site that never made a sample.
// Forge SQL refuses LEADING and every hint outside the list in test/platform/db/forge-sql-policy.ts.
const planRowsQuery = sampleItemKinds
  .map(
    ([objectType, itemType]) =>
      `(SELECT /*+ INL_JOIN(item) */ 1 AS found
        FROM sample_record AS sample
        JOIN item ON item.handover_id = CAST(? AS SIGNED)
          AND item.item_type = '${itemType}' AND item.ref_id = sample.ref_id
        WHERE sample.object_type = '${objectType}' AND sample.ref_id IS NOT NULL
          AND sample.status IN (${recordedStatuses})
          AND (? = 'admin' OR item.found_as = 'preparer')
        LIMIT 1)`,
  )
  .join(' UNION ALL ')

const toRecord = (row: SqlRow): SampleRecord => ({
  seq: Number(row['seq']),
  objectType: row['object_type'] as SampleRecord['objectType'],
  refId: row['ref_id'] === null ? null : sqlText(row['ref_id']),
  parentRef: sqlText(row['parent_ref']),
  createdBy: sqlText(row['created_by']),
  marker: row['marker'] === null ? null : sqlText(row['marker']),
  status: row['status'] as SampleRecord['status'],
})

export const sampleRecordsIn = (sql: SqlPort): SampleRecordsPort => ({
  hasPlanRows: async (handoverId, seenBy) =>
    (
      await sql.select(
        `SELECT found FROM (${planRowsQuery}) AS plan_rows LIMIT 1`,
        sampleItemKinds.flatMap(() => [handoverId, seenBy]),
      )
    ).length > 0,
  known: async (refs) => {
    if (refs.length === 0) return []
    return (
      await sql.select(
        `SELECT DISTINCT object_type, ref_id FROM sample_record
         WHERE status IN (${recordedStatuses})
           AND (object_type, ref_id) IN (${refs.map(() => '(?, ?)').join(', ')})
         LIMIT ${refs.length}`,
        refs.flatMap(({ objectType, refId }) => [objectType, refId]),
      )
    ).map((row) => ({
      objectType: row['object_type'] as SampleRecord['objectType'],
      refId: sqlText(row['ref_id']),
    }))
  },
  listActive: async () =>
    (
      await sql.select(
        `SELECT seq, object_type, ref_id, parent_ref, created_by, marker, status
         FROM sample_record
         WHERE status IN ('creating', 'created', 'unresolved') ORDER BY seq, id LIMIT ${activeLimit}`,
        [],
      )
    ).map(toRecord),
  begin: async (record) => {
    await sql.change(
      `INSERT INTO sample_record (created_by, seq, object_type, parent_ref, marker, status)
       VALUES (?, ?, ?, ?, ?, 'creating')`,
      [record.createdBy, record.seq, record.objectType, record.parentRef, record.marker],
    )
  },
  markCreated: async (seq, refId) => {
    await sql.change(
      `UPDATE sample_record SET ref_id = ?, status = 'created'
       WHERE status = 'creating' AND seq = ? LIMIT 1`,
      [refId, seq],
    )
  },
  close: async (seq, status, at) => {
    await sql.change(
      `UPDATE sample_record SET status = ?, removed_at = ?
       WHERE status IN ('creating', 'created') AND seq = ? LIMIT 1`,
      [status, sqlTime(at), seq],
    )
  },
  leaveUnresolved: async (seq) => {
    await sql.change(
      `UPDATE sample_record SET status = 'unresolved'
       WHERE status = 'creating' AND seq = ? LIMIT 1`,
      [seq],
    )
  },
  closeUnresolved: async (marker, status, at) => {
    await sql.change(
      `UPDATE sample_record SET status = ?, removed_at = ?
       WHERE status = 'unresolved' AND marker = ? LIMIT 1`,
      [status, sqlTime(at), marker],
    )
  },
  countClosedSince: async (at) => {
    const rows = await sql.select(
      `SELECT status, COUNT(*) AS closed FROM sample_record
       WHERE removed_at >= ? AND status NOT IN ('creating', 'created', 'unresolved') GROUP BY status`,
      [sqlTime(at)],
    )
    return Object.fromEntries(
      rows.map((row) => [row['status'] as ClosedStatus, Number(row['closed'])]),
    )
  },
})
