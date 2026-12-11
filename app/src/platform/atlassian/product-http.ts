import { AppError } from '../../shared/errors'

export type ProductRequest = {
  method: 'GET' | 'POST' | 'PUT' | 'DELETE'
  path: string
  body?: unknown
}

export type ProductAnswer = {
  status: number
  header: (name: string) => string | null
  json: () => Promise<unknown>
}

export type ProductHttp = (request: ProductRequest) => Promise<ProductAnswer>

export const productPath = (parts: TemplateStringsArray, ...values: (string | number)[]): string =>
  parts.reduce(
    (path, part, index) =>
      index === 0 ? part : `${path}${encodeURIComponent(String(values[index - 1]))}${part}`,
    '',
  )

const retryAfterSeconds = (answer: ProductAnswer): number | undefined => {
  const header = answer.header('Retry-After')
  const seconds = header === null ? Number.NaN : Number(header)
  return Number.isFinite(seconds) ? seconds : undefined
}

export const errorForAnswer = (answer: ProductAnswer): AppError => {
  if (answer.status === 401 || answer.status === 403) return new AppError('NOT_ALLOWED')
  if (answer.status === 404) return new AppError('NOT_VISIBLE')
  if (answer.status === 400) return new AppError('REFUSED')
  if (answer.status === 409) return new AppError('CONFLICT')
  if (answer.status === 429) return new AppError('RATE_LIMITED', retryAfterSeconds(answer))
  if (answer.status >= 500) return new AppError('PRODUCT_UNAVAILABLE', retryAfterSeconds(answer))
  return new AppError('UNKNOWN')
}

const expectSuccess = (answer: ProductAnswer): void => {
  if (answer.status < 200 || answer.status > 299) throw errorForAnswer(answer)
}

export const readJson = async (answer: ProductAnswer): Promise<unknown> => {
  expectSuccess(answer)
  return answer.json()
}

export const readNothing = (answer: ProductAnswer): void => {
  expectSuccess(answer)
}
