import type { Envelope, Route } from './pipeline'

export const routeLog = <Value>(
  name: string,
  route: Route<Value>,
  envelope: Envelope<Value>,
): Record<string, unknown> =>
  envelope.ok
    ? { route: name, outcome: 'ok', ...route.summarize?.(envelope.value) }
    : { route: name, outcome: envelope.code }
