import type { SavedStep, StepKey, StepStatesPort } from '../../src/platform/db/step-states-port'

export type StoredStep = Partial<SavedStep> & {
  leaseOwner: string | null
  leaseUntil: number | null
}

export type FakeStepStates = StepStatesPort & { state: { rows: Map<string, StoredStep> } }

const idOf = ({ handoverId, phase, step }: StepKey) => `${handoverId}/${phase}/${step}`

export const fakeStepStates = (): FakeStepStates => {
  const rows = new Map<string, StoredStep>()
  const row = (key: StepKey) => rows.get(idOf(key))
  return {
    state: { rows },
    takeLease: (key, { owner, now, until }) => {
      const current = row(key) ?? { leaseOwner: null, leaseUntil: null }
      if (current.leaseUntil === null || current.leaseUntil < now) {
        rows.set(idOf(key), { ...current, leaseOwner: owner, leaseUntil: until })
      }
      return Promise.resolve(row(key)?.leaseOwner === owner)
    },
    read: (key) => {
      const current = row(key)
      return Promise.resolve(
        current?.cursor === undefined
          ? undefined
          : {
              cursor: structuredClone(current.cursor),
              done: current.done ?? false,
              processed: current.processed ?? 0,
            },
      )
    },
    save: (key, owner, saved) => {
      const current = row(key)
      const held = current?.leaseOwner === owner
      if (held) rows.set(idOf(key), { ...current, ...structuredClone(saved) })
      return Promise.resolve(held)
    },
    release: (key, owner) => {
      const current = row(key)
      if (current?.leaseOwner === owner) {
        rows.set(idOf(key), { ...current, leaseOwner: null, leaseUntil: null })
      }
      return Promise.resolve()
    },
  }
}
