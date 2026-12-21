// Forge SQL refuses every optimizer hint outside this list with "Query hint ... is not allowed"
// (https://developer.atlassian.com/platform/forge/storage-reference/sql-query-policy/).
export const forgeSqlHints = [
  'USE_INDEX',
  'IGNORE_INDEX',
  'FORCE_INDEX',
  'ORDER_INDEX',
  'NO_ORDER_INDEX',
  'HASH_JOIN',
  'MERGE_JOIN',
  'INL_JOIN',
  'INL_HASH_JOIN',
  'INL_MERGE_JOIN',
  'BKA',
  'NO_BKA',
  'BNL',
  'NO_BNL',
]

const hintComments = /\/\*\+([\s\S]*?)\*\//g

export const refusedHints = (query: string): string[] =>
  [...query.matchAll(hintComments)]
    .flatMap(([, hints]) => [...(hints ?? '').matchAll(/([A-Za-z_]+)\s*\(/g)])
    .map(([, name]) => (name ?? '').toUpperCase())
    .filter((name) => !forgeSqlHints.includes(name))

export const mustBeAllowedHints = (query: string): void => {
  const refused = refusedHints(query)
  if (refused.length > 0) throw new Error(`Query hint ${refused.join(', ')} is not allowed`)
}
