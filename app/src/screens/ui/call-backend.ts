import { invoke } from '@forge/bridge'
import type { Envelope } from '../../shared/pipeline'

type WithMetadata<Value> = { body: Value }

const unwrap = <Value>(answer: Envelope<Value> | WithMetadata<Envelope<Value>>): Envelope<Value> =>
  'body' in answer ? answer.body : answer

const unreachable: Envelope<never> = { ok: false, code: 'UNKNOWN' }

export const callBackend = async <Value>(
  resolverName: string,
  payload?: Record<string, string>,
): Promise<Envelope<Value>> => {
  try {
    return unwrap(await invoke<Envelope<Value>>(resolverName, payload))
  } catch {
    return unreachable
  }
}
