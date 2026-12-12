import { AppError, type ErrorCode } from './errors'
import type { Role } from './role'

export type Caller = { accountId: string; role: Role }

export type Access = Role

export type Route<Value, Input = undefined> = {
  access: Access
  readInput?: (payload: unknown) => Input
  run: (caller: Caller, input: Input) => Promise<Value>
  summarize?: (value: Value) => Record<string, unknown>
}

export type Envelope<Value> =
  { ok: true; value: Value } | { ok: false; code: ErrorCode; retryAfterSeconds?: number }

export type AccessCheck = {
  isJiraAdmin: () => Promise<boolean>
  mayPrepare: () => Promise<boolean>
}

const failure = (error: AppError): Envelope<never> =>
  error.retryAfterSeconds === undefined
    ? { ok: false, code: error.code }
    : { ok: false, code: error.code, retryAfterSeconds: error.retryAfterSeconds }

const roleFor = async (access: Access, check: AccessCheck): Promise<Role | null> => {
  if (await check.isJiraAdmin()) return 'admin'
  if (access === 'admin') return null
  return (await check.mayPrepare()) ? 'preparer' : null
}

export const runRoute = async <Value, Input>(
  route: Route<Value, Input>,
  accountId: string | undefined,
  check: AccessCheck,
  payload?: unknown,
): Promise<Envelope<Value>> => {
  try {
    const role = accountId === undefined ? null : await roleFor(route.access, check)
    if (accountId === undefined || role === null) return failure(new AppError('NOT_ALLOWED'))
    const input = route.readInput ? route.readInput(payload) : (undefined as Input)
    return { ok: true, value: await route.run({ accountId, role }, input) }
  } catch (error) {
    if (error instanceof AppError) return failure(error)
    throw error
  }
}

export function defineRoute<Value>(route: Route<Value>): Route<Value>
export function defineRoute<Value, Input>(
  route: Route<Value, Input> & { readInput: (payload: unknown) => Input },
): Route<Value, Input>
export function defineRoute<Value, Input>(route: Route<Value, Input>): Route<Value, Input> {
  return route
}
