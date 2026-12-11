export type HandoverStatus = 'scanning' | 'preparing'

export type HandoverSource = 'admin_page'

export type Handover = {
  id: string
  number: number
  leaverAccountId: string
  leaverName: string | null
  preparedBy: string
  status: HandoverStatus
}

export type HandoverListing = Handover & { items: number }

export type NewHandover = {
  leaverAccountId: string
  leaverName: string | null
  startedBy: string
  source: HandoverSource
}

export type StartedHandover = { handover: Handover; created: boolean }

export type HandoversPort = {
  start: (handover: NewHandover) => Promise<StartedHandover>
  get: (id: string) => Promise<Handover | undefined>
  listRecent: () => Promise<HandoverListing[]>
  markScanned: (id: string) => Promise<void>
  markScanning: (id: string) => Promise<void>
  isLeaving: (accountId: string) => Promise<boolean>
}
