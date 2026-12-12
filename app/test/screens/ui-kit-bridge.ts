import type { ForgeDoc } from './ui-kit'

type Invoke = (functionKey: string, payload: unknown) => Promise<unknown>

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

type Location = { pathname: string }

export type MemoryHistory = {
  location: Location
  entries: string[]
  listen: (listener: (location: Location) => void) => () => void
  push: (path: string) => void
  replace: (path: string) => void
  go: (delta: number) => void
}

export const memoryHistory = (path: string): MemoryHistory => {
  const listeners = new Set<(location: Location) => void>()
  const history: MemoryHistory = {
    location: { pathname: path },
    entries: [path],
    listen: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    push: (next) => {
      history.entries.push(next)
      history.location = { pathname: next }
      for (const listener of listeners) listener(history.location)
    },
    replace: (next) => {
      history.entries[history.entries.length - 1] = next
      history.location = { pathname: next }
      for (const listener of listeners) listener(history.location)
    },
    go: () => undefined,
  }
  return history
}

type Bridge = {
  invoke: Invoke
  rendered: ForgeDoc | undefined
  history: MemoryHistory
  context: unknown
  navigations: Record<string, unknown>[]
}

export const bridge: Bridge = {
  invoke: () => Promise.reject(new Error('The test gave the backend no answer')),
  rendered: undefined,
  history: memoryHistory('/'),
  context: undefined,
  navigations: [],
}

export const installUiKitBridge = (): void => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  Object.assign(globalThis, {
    self: globalThis,
    __bridge: {
      callBridge: (command: string, data: Record<string, unknown>) => {
        if (command === 'invoke') return bridge.invoke(String(data['functionKey']), data['payload'])
        if (command === 'reconcile') bridge.rendered = data['forgeDoc'] as ForgeDoc
        if (command === 'onError') throw data['error']
        if (command === 'createHistory') return Promise.resolve(bridge.history)
        if (command === 'getContext') return Promise.resolve(bridge.context)
        if (command === 'navigate') {
          bridge.navigations.push(data)
          return Promise.resolve()
        }
        return undefined
      },
    },
  })
}

export const openAt = (path: string): MemoryHistory => {
  bridge.history = memoryHistory(path)
  return bridge.history
}

export const answerInvokes = (invoke: Invoke): void => {
  bridge.invoke = invoke
}

export const openIn = (extension: Record<string, unknown>): void => {
  bridge.context = { extension, moduleKey: 'handover-request-panel' }
  bridge.navigations = []
}
