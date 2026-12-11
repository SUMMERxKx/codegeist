import { AppError } from '../../src/shared/errors'

export type Failure =
  | 'rate-limited'
  | 'unavailable'
  | 'not-allowed'
  | 'not-visible'
  | 'refused'
  | 'not-connected'
  | 'consent-required'
  | 'conflict'

export const rateLimitSeconds = 30

export const consentRequired = (): Error =>
  Object.assign(new Error('Authentication Required'), { name: 'NEEDS_AUTHENTICATION_ERR' })

export const errorFor = (failure: Failure): Error => {
  switch (failure) {
    case 'rate-limited':
      return new AppError('RATE_LIMITED', rateLimitSeconds)
    case 'unavailable':
      return new AppError('PRODUCT_UNAVAILABLE')
    case 'not-allowed':
      return new AppError('NOT_ALLOWED')
    case 'not-visible':
      return new AppError('NOT_VISIBLE')
    case 'refused':
      return new AppError('REFUSED')
    case 'not-connected':
      return new AppError('PRODUCT_NOT_CONNECTED')
    case 'consent-required':
      return consentRequired()
    case 'conflict':
      return new AppError('CONFLICT')
  }
}

export type FailureQueue<Operation extends string> = {
  failNext: (operation: Operation, failure: Failure) => void
}

type Answer<Operation extends string> = <Value>(
  operation: Operation,
  value: () => Value,
) => Promise<Value>

export const failureQueue = <Operation extends string>(): FailureQueue<Operation> & {
  answer: Answer<Operation>
} => {
  const queued = new Map<Operation, Failure[]>()
  return {
    failNext: (operation, failure) => {
      queued.set(operation, [...(queued.get(operation) ?? []), failure])
    },
    answer: (operation, value) => {
      const [next, ...rest] = queued.get(operation) ?? []
      if (next === undefined) return Promise.resolve().then(value)
      queued.set(operation, rest)
      return Promise.reject(errorFor(next))
    },
  }
}

export const portFailures = [
  'rate-limited',
  'unavailable',
  'not-allowed',
  'not-visible',
  'refused',
  'consent-required',
] as const satisfies readonly Failure[]

export const expectedError = (failure: Failure): Record<string, unknown> => {
  const error = errorFor(failure)
  return error instanceof AppError
    ? { code: error.code, retryAfterSeconds: error.retryAfterSeconds }
    : { name: error.name }
}
