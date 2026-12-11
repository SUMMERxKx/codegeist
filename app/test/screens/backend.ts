import { vi } from 'vitest'
import { answerInvokes } from './ui-kit-bridge'

export type FakeBackend = ReturnType<typeof fakeBackend>

export const fakeBackend = (defaults: Record<string, unknown>) => {
  const queued = new Map<string, unknown[]>()
  const call = vi.fn((functionKey: string, payload: unknown) => {
    const [next, ...rest] = queued.get(functionKey) ?? []
    if (next !== undefined) {
      queued.set(functionKey, rest)
      return typeof next === 'function' ? (next as () => Promise<unknown>)() : Promise.resolve(next)
    }
    if (functionKey in defaults) {
      const fallback = defaults[functionKey]
      return Promise.resolve(
        typeof fallback === 'function'
          ? (fallback as (payload: unknown) => unknown)(payload)
          : fallback,
      )
    }
    return Promise.reject(new Error(`No answer for ${functionKey} ${JSON.stringify(payload)}`))
  })
  answerInvokes(call)
  return {
    call,
    answer: (functionKey: string, ...answers: unknown[]) => {
      queued.set(functionKey, [...(queued.get(functionKey) ?? []), ...answers])
    },
    calls: (functionKey: string) => call.mock.calls.filter(([key]) => key === functionKey),
  }
}

export const never = (): Promise<unknown> => new Promise(() => undefined)
