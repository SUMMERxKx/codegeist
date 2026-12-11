export type SqlValue = string | number | boolean | null

export type SqlRow = Record<string, unknown>

export type SqlPort = {
  select: (query: string, params: readonly SqlValue[]) => Promise<SqlRow[]>
  change: (query: string, params: readonly SqlValue[]) => Promise<number>
}
