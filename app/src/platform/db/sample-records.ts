import type { ClosedStatus, SampleRecord, SampleRecordsPort } from './sample-records-port'
import type { SqlPort, SqlRow } from './sql-port'
import { sqlText } from './sql-text'
import { sqlTime } from './sql-time'

const activeLimit = 100

const toRecord = (row: SqlRow): SampleRecord => ({
  seq: Number(row['seq']),
  objectType: row['object_type'] as SampleRecord['objectType'],
  refId: row['ref_id'] === null ? null : sqlText(row['ref_id']),
  parentRef: sqlText(row['parent_ref']),
  createdBy: sqlText(row['created_by']),
  status: row['status'] as SampleRecord['status'],
})

export const sampleRecordsIn = (sql: SqlPort): SampleRecordsPort => ({
  known: async (refs) => {
    if (refs.length === 0) return []
    return (
      await sql.select(
        `SELECT DISTINCT object_type, ref_id FROM sample_record
         WHERE status IN ('created', 'kept', 'removed', 'not_visible')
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
        `SELECT seq, object_type, ref_id, parent_ref, created_by, status FROM sample_record
         WHERE status IN ('creating', 'created') ORDER BY seq LIMIT ${activeLimit}`,
        [],
      )
    ).map(toRecord),
  begin: async (record) => {
    await sql.change(
      `INSERT INTO sample_record (created_by, seq, object_type, parent_ref, status)
       VALUES (?, ?, ?, ?, 'creating')`,
      [record.createdBy, record.seq, record.objectType, record.parentRef],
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
  countClosedSince: async (at) => {
    const rows = await sql.select(
      `SELECT status, COUNT(*) AS closed FROM sample_record
       WHERE removed_at >= ? AND status NOT IN ('creating', 'created') GROUP BY status`,
      [sqlTime(at)],
    )
    return Object.fromEntries(
      rows.map((row) => [row['status'] as ClosedStatus, Number(row['closed'])]),
    )
  },
})
