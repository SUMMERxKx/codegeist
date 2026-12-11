export type SettingKey = 'setting:page-space'

export type SettingsPort = {
  read: (key: SettingKey) => Promise<unknown>
  write: (key: SettingKey, value: unknown) => Promise<void>
}
