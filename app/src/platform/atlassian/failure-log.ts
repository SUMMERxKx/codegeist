import type { ProductHttp, ProductRequest } from './product-http'

export type FailureLine = {
  productCall: 'failed'
  method: ProductRequest['method']
  path: string
  status: number
  errorFields: string[]
  errorKeys: string[]
  messages: number
}

type ErrorBody = {
  errors?: unknown
  errorMessages?: unknown
  errorMessage?: unknown
  i18nErrorMessage?: { i18nKey?: unknown }
}

const keysOf = (value: unknown): string[] =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? Object.keys(value) : []

const countOf = (value: unknown): number => (Array.isArray(value) ? value.length : 0)

// The shape of a refusal only: field ids and message keys. Message text can quote names.
const shapeOf = (body: unknown): Pick<FailureLine, 'errorFields' | 'errorKeys' | 'messages'> => {
  const { errors, errorMessages, errorMessage, i18nErrorMessage } = (body ?? {}) as ErrorBody
  const key = i18nErrorMessage?.i18nKey
  return {
    errorFields: keysOf(errors),
    errorKeys: typeof key === 'string' ? [key] : [],
    messages: countOf(errorMessages) + (typeof errorMessage === 'string' ? 1 : 0),
  }
}

export const logFailures =
  (http: ProductHttp, log: (line: FailureLine) => void): ProductHttp =>
  async (request) => {
    const answer = await http(request)
    if (answer.status < 400) return answer
    const body = await answer.json().catch(() => undefined)
    log({
      productCall: 'failed',
      method: request.method,
      path: request.path.replace(/\?.*$/, ''),
      status: answer.status,
      ...shapeOf(body),
    })
    return { ...answer, json: () => Promise.resolve(body) }
  }
