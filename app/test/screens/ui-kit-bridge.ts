import type { ForgeDoc } from './ui-kit'

type Invoke = (functionKey: string, payload: unknown) => Promise<unknown>

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

export const bridge: { invoke: Invoke; rendered: ForgeDoc | undefined } = {
  invoke: () => Promise.reject(new Error('The test gave the backend no answer')),
  rendered: undefined,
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
        return undefined
      },
    },
  })
}

export const answerInvokes = (invoke: Invoke): void => {
  bridge.invoke = invoke
}
