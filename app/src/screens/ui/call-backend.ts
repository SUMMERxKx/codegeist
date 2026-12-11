import { invoke } from '@forge/bridge'
import type { Envelope } from '../../shared/pipeline'

type WithMetadata<Value> = { body: Value }

const unwrap = <Value>(answer: Envelope<Value> | WithMetadata<Envelope<Value>>): Envelope<Value> =>
  'body' in answer ? answer.body : answer

export const callBackend = async <Value>(resolverName: string): Promise<Envelope<Value>> =>
  unwrap(await invoke<Envelope<Value>>(resolverName))
