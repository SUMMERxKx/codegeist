import { AppError, type ErrorCode } from './errors'
import type { Role } from './role'

export type Person = { accountId: string }

export type Caller = Person & { role: Role }

export type Access = Role | 'anyone'

type RouteParts<Value, Input> = {
  readInput?: (payload: unknown) => Input
  summarize?: (value: Value) => Record<string, unknown>
}

export type RoleRoute<Value, Input = undefined> = RouteParts<Value, Input> & {
  access: Role
  run: (caller: Caller, input: Input) => Promise<Value>
}

export type AnyoneRoute<Value, Input = undefined> = RouteParts<Value, Input> & {
  access: 'anyone'
  run: (person: Person, input: Input) => Promise<Value>
}

export type Route<Value, Input = undefined> = RoleRoute<Value, Input> | AnyoneRoute<Value, Input>

export type Envelope<Value> =
  { ok: true; value: Value } | { ok: false; code: ErrorCode; retryAfterSeconds?: number }

export type AccessCheck = {
  isJiraAdmin: () => Promise<boolean>
  mayPrepare: () => Promise<boolean>
}

export type Gate = () => Promise<void>

const failure = (error: AppError): Envelope<never> =>
  error.retryAfterSeconds === undefined
    ? { ok: false, code: error.code }
    : { ok: false, code: error.code, retryAfterSeconds: error.retryAfterSeconds }

const roleFor = async (access: Role, check: AccessCheck): Promise<Role | null> => {
  if (await check.isJiraAdmin()) return 'admin'
  if (access === 'admin') return null
  return (await check.mayPrepare()) ? 'preparer' : null
}

const passed: Gate = () => Promise.resolve()

const answer = async <Value, Input>(
  route: Route<Value, Input>,
  accountId: string,
  check: AccessCheck,
  gate: Gate,
  payload: unknown,
): Promise<Value> => {
  if (route.access === 'anyone') {
    await gate()
    const input = route.readInput ? route.readInput(payload) : (undefined as Input)
    return route.run({ accountId }, input)
  }
  const role = await roleFor(route.access, check)
  if (role === null) throw new AppError('NOT_ALLOWED')
  await gate()
  const input = route.readInput ? route.readInput(payload) : (undefined as Input)
  return route.run({ accountId, role }, input)
}

export const runRoute = async <Value, Input>(
  route: Route<Value, Input>,
  accountId: string | undefined,
  check: AccessCheck,
  payload?: unknown,
  gate: Gate = passed,
): Promise<Envelope<Value>> => {
  try {
    if (accountId === undefined) return failure(new AppError('NOT_ALLOWED'))
    return { ok: true, value: await answer(route, accountId, check, gate, payload) }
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
