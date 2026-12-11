import { AppError, type ErrorCode } from './errors'

export type Caller = { accountId: string }

export type Access = 'admin'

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
}

const failure = (error: AppError): Envelope<never> =>
  error.retryAfterSeconds === undefined
    ? { ok: false, code: error.code }
    : { ok: false, code: error.code, retryAfterSeconds: error.retryAfterSeconds }

const mayCall: Record<Access, (check: AccessCheck) => Promise<boolean>> = {
  admin: (check) => check.isJiraAdmin(),
}

export const runRoute = async <Value, Input>(
  route: Route<Value, Input>,
  caller: Caller | undefined,
  check: AccessCheck,
  payload?: unknown,
): Promise<Envelope<Value>> => {
  try {
    if (!caller || !(await mayCall[route.access](check))) {
      return failure(new AppError('NOT_ALLOWED'))
    }
    const input = route.readInput ? route.readInput(payload) : (undefined as Input)
    return { ok: true, value: await route.run(caller, input) }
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
