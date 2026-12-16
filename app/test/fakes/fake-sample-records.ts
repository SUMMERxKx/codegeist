import type {
  ClosedStatus,
  SampleRecord,
  SampleRecordsPort,
  SampleStatus,
} from '../../src/platform/db/sample-records-port'

export type StoredSampleRecord = Omit<SampleRecord, 'status'> & {
  status: SampleStatus
  removedAt: number | null
}

export type FakeSampleRecords = SampleRecordsPort & { state: { rows: StoredSampleRecord[] } }

const isActive = (row: StoredSampleRecord): row is StoredSampleRecord & SampleRecord =>
  row.status === 'creating' || row.status === 'created'

export const fakeSampleRecords = (): FakeSampleRecords => {
  const state = { rows: [] as StoredSampleRecord[] }
  const active = (seq: number) => state.rows.find((row) => isActive(row) && row.seq === seq)
  return {
    state,
    known: (refs) =>
      Promise.resolve(
        refs.filter(
          ({ objectType, refId }, index) =>
            refs.findIndex((ref) => ref.objectType === objectType && ref.refId === refId) ===
              index &&
            state.rows.some(
              (row) =>
                row.objectType === objectType &&
                row.refId === refId &&
                ['created', 'kept', 'removed', 'not_visible'].includes(row.status),
            ),
        ),
      ),
    listActive: () =>
      Promise.resolve(
        state.rows
          .filter(isActive)
          .sort((a, b) => a.seq - b.seq)
          .map(({ seq, objectType, refId, parentRef, createdBy, status }) => ({
            seq,
            objectType,
            refId,
            parentRef,
            createdBy,
            status,
          })),
      ),
    begin: (record) => {
      state.rows.push({ ...record, refId: null, status: 'creating', removedAt: null })
      return Promise.resolve()
    },
    markCreated: (seq, refId) => {
      const row = active(seq)
      if (row?.status === 'creating') Object.assign(row, { refId, status: 'created' })
      return Promise.resolve()
    },
    close: (seq, status, at) => {
      const row = active(seq)
      if (row) Object.assign(row, { status, removedAt: at })
      return Promise.resolve()
    },
    countClosedSince: (at) => {
      const counts: Partial<Record<ClosedStatus, number>> = {}
      for (const { status, removedAt } of state.rows) {
        if (status === 'creating' || status === 'created') continue
        if (removedAt === null || removedAt < at) continue
        counts[status] = (counts[status] ?? 0) + 1
      }
      return Promise.resolve(counts)
    },
  }
}
