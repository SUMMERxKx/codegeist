import type {
  ProductAnswer,
  ProductHttp,
  ProductRequest,
} from '../../src/platform/atlassian/product-http'

export type Recording = {
  status: number
  headers?: Record<string, string>
  body?: unknown
}

export type Recordings = Record<string, Recording>

export type RecordedHttp = ProductHttp & {
  failNext: (route: string, recording: Recording) => void
  calls: string[]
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
  const failures = new Map<string, Recording>()
  const calls: string[] = []

  const http = (request: ProductRequest): Promise<ProductAnswer> => {
    const route = routeOf(request)
    calls.push(route)
    const failure = failures.get(route)
    if (failure) {
      failures.delete(route)
      return Promise.resolve(answerFrom(failure))
    }
    const recording = recordings[route]
    if (!recording) throw new Error(`No recording for ${route}`)
    return Promise.resolve(answerFrom(recording))
  }

  return Object.assign(http, {
    failNext: (route: string, recording: Recording) => failures.set(route, recording),
    calls,
  })
}
