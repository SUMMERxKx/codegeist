import { AppError } from '../../shared/errors'

export type RequestRef = { requestKey: string }

const requestKeyPattern = /^[A-Z][A-Z0-9_]{0,254}-[1-9]\d{0,18}$/

export const isRequestKey = (value: unknown): value is string =>
  typeof value === 'string' && requestKeyPattern.test(value)

export const readRequestRef = (payload: unknown): RequestRef => {
  const requestKey = (payload as { requestKey?: unknown } | null | undefined)?.requestKey
  if (!isRequestKey(requestKey)) throw new AppError('INVALID_INPUT')
  return { requestKey }
}
