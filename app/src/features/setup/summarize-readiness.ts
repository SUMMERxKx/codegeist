import type { Readiness } from './check-readiness'

export const summarizeReadiness = (readiness: Readiness): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(readiness).map(([row, line]) => [
      row,
      line.state === 'attention' && line.code
        ? `${line.state} ${line.reason} ${line.code}`
        : `${line.state} ${line.reason} ${String(line.count)}`,
    ]),
  )
