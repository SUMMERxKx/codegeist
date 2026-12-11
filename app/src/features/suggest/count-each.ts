export const countEach = (accountIds: string[]): Map<string, number> => {
  const counts = new Map<string, number>()
  for (const accountId of accountIds) counts.set(accountId, (counts.get(accountId) ?? 0) + 1)
  return counts
}
