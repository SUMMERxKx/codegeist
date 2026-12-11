import type {
  ProductAnswer,
  ProductHttp,
  ProductRequest,
} from '../../src/platform/atlassian/product-http'
import { consentRequired, rateLimitSeconds, type Failure } from './failures'

export type Recording = {
  status: number
  headers?: Record<string, string>
  body?: unknown
}

export type Recordings = Record<string, Recording>

export type HttpFailure = Exclude<Failure, 'not-connected'>

export type RecordedHttp = ProductHttp & {
  answerNext: (route: string, recording: Recording) => void
  failNext: (route: string, failure: HttpFailure) => void
  calls: string[]
  sent: ProductRequest[]
}

export const answerFor = (failure: Exclude<HttpFailure, 'consent-required'>): Recording => {
  switch (failure) {
    case 'rate-limited':
      return { status: 429, headers: { 'Retry-After': String(rateLimitSeconds) } }
    case 'unavailable':
      return { status: 503 }
    case 'not-allowed':
      return { status: 403 }
    case 'not-visible':
      return { status: 404 }
    case 'refused':
      return { status: 400 }
    case 'conflict':
      return { status: 409 }
  }
}

const routeOf = (request: ProductRequest): string => `${request.method} ${request.path}`

const answerFrom = (recording: Recording): ProductAnswer => ({
  status: recording.status,
  header: (name) =>
    Object.entries(recording.headers ?? {}).find(
      ([key]) => key.toLowerCase() === name.toLowerCase(),
    )?.[1] ?? null,
  json: () => Promise.resolve(structuredClone(recording.body)),
})

export const recordedHttp = (recordings: Recordings): RecordedHttp => {
  const next = new Map<string, Recording | 'consent-required'>()
  const calls: string[] = []
  const sent: ProductRequest[] = []

  const http = (request: ProductRequest): Promise<ProductAnswer> => {
    const route = routeOf(request)
    calls.push(route)
    sent.push(request)
    const queued = next.get(route)
    next.delete(route)
    if (queued === 'consent-required') return Promise.reject(consentRequired())
    const recording = queued ?? recordings[route]
    if (!recording) throw new Error(`No recording for ${route}`)
    return Promise.resolve(answerFrom(recording))
  }

  return Object.assign(http, {
    answerNext: (route: string, recording: Recording) => next.set(route, recording),
    failNext: (route: string, failure: HttpFailure) =>
      next.set(route, failure === 'consent-required' ? failure : answerFor(failure)),
    calls,
    sent,
  })
}
