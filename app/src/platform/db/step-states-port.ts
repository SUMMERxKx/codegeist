export type StepKey = { handoverId: string; phase: string; step: string }

export type SavedStep = { cursor: unknown; done: boolean; processed: number }

export type Lease = { owner: string; now: number; until: number }

export type StepStatesPort = {
  takeLease: (key: StepKey, lease: Lease) => Promise<boolean>
  read: (key: StepKey) => Promise<SavedStep | undefined>
  save: (key: StepKey, owner: string, saved: SavedStep) => Promise<boolean>
  release: (key: StepKey, owner: string) => Promise<void>
}
