import type { Envelope, Route } from './pipeline'

export const routeLog = <Value, Input>(
  name: string,
  route: Route<Value, Input>,
  envelope: Envelope<Value>,
): Record<string, unknown> =>
  envelope.ok
    ? { route: name, outcome: 'ok', ...route.summarize?.(envelope.value) }
    : { route: name, outcome: envelope.code }
