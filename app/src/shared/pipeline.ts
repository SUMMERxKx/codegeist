import { AppError, type ErrorCode } from './errors'

export type Caller = { accountId: string }

export type Access = 'admin'

export type Route<Value> = {
  access: Access
  run: (caller: Caller) => Promise<Value>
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

export const runRoute = async <Value>(
  route: Route<Value>,
  caller: Caller | undefined,
  check: AccessCheck,
): Promise<Envelope<Value>> => {
  try {
    if (!caller || !(await mayCall[route.access](check))) {
      return failure(new AppError('NOT_ALLOWED'))
    }
    return { ok: true, value: await route.run(caller) }
  } catch (error) {
    if (error instanceof AppError) return failure(error)
    throw error
  }
}

export const defineRoute = <Value>(route: Route<Value>): Route<Value> => route
