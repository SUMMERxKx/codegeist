export type SampleObjectType =
  'component' | 'work_item' | 'filter' | 'dashboard' | 'page' | 'request'

export type ActiveStatus = 'creating' | 'created' | 'unresolved'

export type ClosedStatus = 'removed' | 'kept' | 'not_visible' | 'not_made'

export type SampleStatus = ActiveStatus | ClosedStatus

export type SampleRecord = {
  seq: number
  objectType: SampleObjectType
  refId: string | null
  parentRef: string
  createdBy: string
  // Null only on a record made before Handover wrote a reference into what it makes.
  marker: string | null
  status: ActiveStatus
}

export type NewSampleRecord = Pick<
  SampleRecord,
  'seq' | 'objectType' | 'parentRef' | 'createdBy'
> & { marker: string }

export type SampleRef = { objectType: SampleObjectType; refId: string }

export type SampleRecordsPort = {
  hasPlanRows: (handoverId: string, seenBy: 'admin' | 'preparer') => Promise<boolean>
  known: (refs: SampleRef[]) => Promise<SampleRef[]>
  listActive: () => Promise<SampleRecord[]>
  begin: (record: NewSampleRecord) => Promise<void>
  markCreated: (seq: number, refId: string) => Promise<void>
  leaveUnresolved: (seq: number) => Promise<void>
  close: (seq: number, status: ClosedStatus, at: number) => Promise<void>
  closeUnresolved: (marker: string, status: ClosedStatus, at: number) => Promise<void>
  countClosedSince: (at: number) => Promise<Partial<Record<ClosedStatus, number>>>
}
