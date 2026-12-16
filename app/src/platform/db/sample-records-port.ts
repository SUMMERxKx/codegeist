export type SampleObjectType =
  'component' | 'work_item' | 'filter' | 'dashboard' | 'page' | 'request'

export type SampleStatus = 'creating' | 'created' | 'removed' | 'kept' | 'not_visible' | 'not_made'

export type ClosedStatus = Exclude<SampleStatus, 'creating' | 'created'>

export type SampleRecord = {
  seq: number
  objectType: SampleObjectType
  refId: string | null
  parentRef: string
  createdBy: string
  status: Extract<SampleStatus, 'creating' | 'created'>
}

export type NewSampleRecord = Pick<SampleRecord, 'seq' | 'objectType' | 'parentRef' | 'createdBy'>

export type SampleRef = { objectType: SampleObjectType; refId: string }

export type SampleRecordsPort = {
  hasPlanRows: (handoverId: string, seenBy: 'admin' | 'preparer') => Promise<boolean>
  known: (refs: SampleRef[]) => Promise<SampleRef[]>
  listActive: () => Promise<SampleRecord[]>
  begin: (record: NewSampleRecord) => Promise<void>
  markCreated: (seq: number, refId: string) => Promise<void>
  close: (seq: number, status: ClosedStatus, at: number) => Promise<void>
  countClosedSince: (at: number) => Promise<Partial<Record<ClosedStatus, number>>>
}
