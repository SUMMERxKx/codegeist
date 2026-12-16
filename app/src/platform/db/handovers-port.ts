export type HandoverStatus =
  'scanning' | 'preparing' | 'sent_back' | 'waiting' | 'applying' | 'done' | 'cancelled'

// A closed handover no longer holds its leaver: they may be a successor, or get a new handover.
export type ClosedStatus = Extract<HandoverStatus, 'done' | 'cancelled'>

export type HandoverSource = 'admin_page' | 'request_panel'

export type Handover = {
  id: string
  number: number
  leaverAccountId: string
  leaverName: string | null
  preparedBy: string
  status: HandoverStatus
  defaultSuccessor: string | null
  requestKey: string | null
}

export type HandoverListing = Handover & { items: number }

export type NewHandover = {
  leaverAccountId: string
  leaverName: string | null
  startedBy: string
  source: HandoverSource
  requestKey: string | null
}

export type StartedHandover = { handover: Handover; created: boolean }

export type HandoverPage = { pageId: string; url: string | null; spaceId: string }

export type HandoversPort = {
  start: (handover: NewHandover) => Promise<StartedHandover>
  get: (id: string) => Promise<Handover | undefined>
  latestForRequest: (requestKey: string) => Promise<Handover | undefined>
  latestForLeaver: (leaverAccountId: string) => Promise<Handover | undefined>
  byNumber: (number: number) => Promise<Handover | undefined>
  linkRequest: (id: string, requestKey: string) => Promise<boolean>
  listOpen: (preparedBy: string | null) => Promise<{ handovers: HandoverListing[]; more: boolean }>
  listRecent: (preparedBy: string | null) => Promise<HandoverListing[]>
  move: (id: string, from: HandoverStatus, to: HandoverStatus) => Promise<boolean>
  close: (id: string, from: HandoverStatus, to: ClosedStatus) => Promise<boolean>
  setDefaultSuccessor: (id: string, accountId: string) => Promise<void>
  setPreparer: (id: string, status: HandoverStatus, preparedBy: string) => Promise<boolean>
  isLeaving: (accountId: string) => Promise<boolean>
  pageOf: (id: string) => Promise<HandoverPage | undefined>
  savePage: (id: string, page: HandoverPage) => Promise<void>
}
