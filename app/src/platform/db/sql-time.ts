export const sqlTime = (epochMs: number): string =>
  new Date(epochMs).toISOString().replace('T', ' ').replace('Z', '')
