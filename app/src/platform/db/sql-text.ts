export const sqlText = (value: unknown): string =>
  typeof value === 'number' || typeof value === 'bigint' ? value.toString() : (value as string)
