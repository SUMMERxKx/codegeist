import { describe, expect, test, vi } from 'vitest'
import { AppError } from '../../src/shared/errors'
import { runRoute, type Route } from '../../src/shared/pipeline'

const caller = { accountId: '712020:admin' }
const admin = { isJiraAdmin: () => Promise.resolve(true) }
const notAdmin = { isJiraAdmin: () => Promise.resolve(false) }

const adminRoute = (run: Route<string>['run']): Route<string> => ({ access: 'admin', run })

describe('pipeline', () => {
  test('runs an admin route for a Jira admin and wraps its value', async () => {
    const route = adminRoute(() => Promise.resolve('done'))

    await expect(runRoute(route, caller, admin)).resolves.toEqual({ ok: true, value: 'done' })
  })

  test('refuses a caller who is not a Jira admin without running the route', async () => {
    const run = vi.fn(() => Promise.resolve('done'))

    await expect(runRoute(adminRoute(run), caller, notAdmin)).resolves.toEqual({
      ok: false,
      code: 'NOT_ALLOWED',
    })
    expect(run).not.toHaveBeenCalled()
  })

  test('refuses a call that carries no account', async () => {
    const route = adminRoute(() => Promise.resolve('done'))

    await expect(runRoute(route, undefined, admin)).resolves.toMatchObject({
      code: 'NOT_ALLOWED',
    })
  })

  test('turns an app error into its code and wait', async () => {
    const route = adminRoute(() => Promise.reject(new AppError('RATE_LIMITED', 12)))

    await expect(runRoute(route, caller, admin)).resolves.toEqual({
      ok: false,
      code: 'RATE_LIMITED',
      retryAfterSeconds: 12,
    })
  })

  test('lets platform errors through, so Forge can ask the person for consent', async () => {
    const consent = Object.assign(new Error('Authentication Required'), {
      name: 'NEEDS_AUTHENTICATION_ERR',
    })
    const route = adminRoute(() => Promise.reject(consent))

    await expect(runRoute(route, caller, admin)).rejects.toBe(consent)
  })
})
