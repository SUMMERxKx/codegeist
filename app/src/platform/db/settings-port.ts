export type SettingKey = 'setting:page-space' | 'setting:ai-writes'

export type SettingsPort = {
  read: (key: SettingKey) => Promise<unknown>
  write: (key: SettingKey, value: unknown) => Promise<void>
}
