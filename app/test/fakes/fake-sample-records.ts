import { sampleItemKinds } from '../../src/platform/db/sample-item-kinds'
import { fakeItems, type FakeItems } from './fake-items'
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

const isOpen = ({ status }: StoredSampleRecord) => status === 'creating' || status === 'created'

const isActive = (row: StoredSampleRecord): row is StoredSampleRecord & SampleRecord =>
  isOpen(row) || row.status === 'unresolved'

export const fakeSampleRecords = (items: FakeItems = fakeItems()): FakeSampleRecords => {
  const state = { rows: [] as StoredSampleRecord[] }
  const active = (seq: number) => state.rows.find((row) => isOpen(row) && row.seq === seq)
  return {
    state,
    hasPlanRows: (handoverId, seenBy) =>
      Promise.resolve(
        state.rows.some(
          (record) =>
            record.refId !== null &&
            ['created', 'kept', 'removed', 'not_visible'].includes(record.status) &&
            items.state.rows.some(
              (item) =>
                item.handoverId === handoverId &&
                (seenBy === 'admin' || item.foundAs === 'preparer') &&
                item.refId === record.refId &&
                sampleItemKinds.some(
                  ([objectType, itemType]) =>
                    objectType === record.objectType && itemType === item.itemType,
                ),
            ),
        ),
      ),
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
          .map(({ seq, objectType, refId, parentRef, createdBy, status, marker }) => ({
            seq,
            objectType,
            refId,
            parentRef,
            createdBy,
            marker,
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
    leaveUnresolved: (seq) => {
      const row = active(seq)
      if (row?.status === 'creating') row.status = 'unresolved'
      return Promise.resolve()
    },
    closeUnresolved: (marker, status, at) => {
      const row = state.rows.find((each) => each.status === 'unresolved' && each.marker === marker)
      if (row) Object.assign(row, { status, removedAt: at })
      return Promise.resolve()
    },
    countClosedSince: (at) => {
      const counts: Partial<Record<ClosedStatus, number>> = {}
      for (const { status, removedAt } of state.rows) {
        if (status === 'creating' || status === 'created' || status === 'unresolved') continue
        if (removedAt === null || removedAt < at) continue
        counts[status] = (counts[status] ?? 0) + 1
      }
      return Promise.resolve(counts)
    },
  }
}
