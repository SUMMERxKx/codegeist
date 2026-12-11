import type { SettingKey, SettingsPort } from '../../src/platform/db/settings-port'
import { failureQueue, type FailureQueue } from './failures'

export type FakeSettings = SettingsPort &
  FailureQueue<keyof SettingsPort> & { state: Partial<Record<SettingKey, unknown>> }

export const fakeSettings = (): FakeSettings => {
  const state: Partial<Record<SettingKey, unknown>> = {}
  const failures = failureQueue<keyof SettingsPort>()
  return {
    failNext: failures.failNext,
    state,
    read: (key) => failures.answer('read', () => structuredClone(state[key])),
    write: (key, value) =>
      failures.answer('write', () => {
        state[key] = structuredClone(value)
      }),
  }
}
