import { describe, expect, test } from 'vitest'
import { defineRoute } from '../../src/shared/pipeline'
import { routeLog } from '../../src/shared/route-log'

const route = defineRoute({
  access: 'admin',
  run: () => Promise.resolve({ secret: 'never logged', count: 3 }),
  summarize: (value) => ({ count: value.count }),
})

describe('route log', () => {
  test('a successful call logs its route, ok, and only what the route summarizes', () => {
    expect(routeLog('getThing', route, { ok: true, value: { secret: 'x', count: 3 } })).toEqual({
      route: 'getThing',
      outcome: 'ok',
      count: 3,
    })
  })

  test('a refused or failed call logs its error code', () => {
    expect(routeLog('getThing', route, { ok: false, code: 'NOT_ALLOWED' })).toEqual({
      route: 'getThing',
      outcome: 'NOT_ALLOWED',
    })
  })

  test('a route without a summary logs only its outcome', () => {
    const plain = defineRoute({ access: 'admin', run: () => Promise.resolve('value') })

    expect(routeLog('plain', plain, { ok: true, value: 'value' })).toEqual({
      route: 'plain',
      outcome: 'ok',
    })
  })
})
