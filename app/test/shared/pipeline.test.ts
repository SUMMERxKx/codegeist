import { describe, expect, test, vi } from 'vitest'
import { AppError } from '../../src/shared/errors'
import { defineRoute, runRoute, type RoleRoute, type Route } from '../../src/shared/pipeline'

const caller = '712020:admin'
const holds = (isJiraAdmin: boolean, mayPrepare: boolean) => ({
  isJiraAdmin: vi.fn(() => Promise.resolve(isJiraAdmin)),
  mayPrepare: vi.fn(() => Promise.resolve(mayPrepare)),
})
const admin = holds(true, false)
const notAdmin = holds(false, false)

type RoleRun = RoleRoute<string>['run']

const adminRoute = (run: RoleRun): Route<string> => ({ access: 'admin', run })

const preparerRoute = (run: RoleRun): Route<string> => ({ access: 'preparer', run })

const closed = () => Promise.reject(new AppError('AI_WRITES_OFF'))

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

  test('a route that reads input gets the payload as its reader made it', async () => {
    const route = defineRoute({
      access: 'admin',
      readInput: (payload) => (payload as { name: string }).name,
      run: (_caller, name: string) => Promise.resolve(`hello ${name}`),
    })

    await expect(runRoute(route, caller, admin, { name: 'Sam' })).resolves.toEqual({
      ok: true,
      value: 'hello Sam',
    })
  })

  test('input the reader refuses is answered with its code, and the route never runs', async () => {
    const run = vi.fn(() => Promise.resolve('done'))
    const route = defineRoute({
      access: 'admin',
      readInput: () => {
        throw new AppError('INVALID_INPUT')
      },
      run,
    })

    await expect(runRoute(route, caller, admin, {})).resolves.toEqual({
      ok: false,
      code: 'INVALID_INPUT',
    })
    expect(run).not.toHaveBeenCalled()
  })

  test('input is read only after the caller is allowed', async () => {
    const readInput = vi.fn(() => 'x')
    const route = defineRoute({ access: 'admin', readInput, run: () => Promise.resolve('done') })

    await runRoute(route, caller, notAdmin, {})

    expect(readInput).not.toHaveBeenCalled()
  })

  test('a Jira admin runs a route as an admin, without asking about Prepare handovers', async () => {
    const check = holds(true, true)
    const run = vi.fn(() => Promise.resolve('done'))

    await runRoute(preparerRoute(run), caller, check)

    expect(run).toHaveBeenCalledWith({ accountId: caller, role: 'admin' }, undefined)
    expect(check.mayPrepare).not.toHaveBeenCalled()
  })

  test('a holder of Prepare handovers runs a preparer route as a preparer', async () => {
    const run = vi.fn(() => Promise.resolve('done'))

    await expect(runRoute(preparerRoute(run), caller, holds(false, true))).resolves.toEqual({
      ok: true,
      value: 'done',
    })
    expect(run).toHaveBeenCalledWith({ accountId: caller, role: 'preparer' }, undefined)
  })

  test('a holder of Prepare handovers is refused an admin route, and nothing runs', async () => {
    const check = holds(false, true)
    const run = vi.fn(() => Promise.resolve('done'))

    await expect(runRoute(adminRoute(run), caller, check)).resolves.toEqual({
      ok: false,
      code: 'NOT_ALLOWED',
    })
    expect(run).not.toHaveBeenCalled()
    expect(check.mayPrepare).not.toHaveBeenCalled()
  })

  test('someone with neither permission is refused a preparer route', async () => {
    const run = vi.fn(() => Promise.resolve('done'))

    await expect(runRoute(preparerRoute(run), caller, notAdmin)).resolves.toEqual({
      ok: false,
      code: 'NOT_ALLOWED',
    })
    expect(run).not.toHaveBeenCalled()
  })

  test('a route open to anyone runs for any signed in person, with no role and no Jira question', async () => {
    const run = vi.fn(() => Promise.resolve('done'))
    const check = holds(false, false)

    await expect(runRoute({ access: 'anyone', run }, caller, check)).resolves.toEqual({
      ok: true,
      value: 'done',
    })
    expect(run).toHaveBeenCalledWith({ accountId: caller }, undefined)
    expect(check.isJiraAdmin).not.toHaveBeenCalled()
  })

  test('a route open to anyone still refuses a call that carries no account', async () => {
    const run = vi.fn(() => Promise.resolve('done'))

    await expect(runRoute({ access: 'anyone', run }, undefined, notAdmin)).resolves.toEqual({
      ok: false,
      code: 'NOT_ALLOWED',
    })
    expect(run).not.toHaveBeenCalled()
  })

  test('a closed gate answers with its code before the input is read, and nothing runs', async () => {
    const readInput = vi.fn(() => 'x')
    const run = vi.fn(() => Promise.resolve('done'))
    const route = defineRoute({ access: 'admin', readInput, run })

    await expect(runRoute(route, caller, admin, {}, closed)).resolves.toEqual({
      ok: false,
      code: 'AI_WRITES_OFF',
    })
    expect(readInput).not.toHaveBeenCalled()
    expect(run).not.toHaveBeenCalled()
  })

  test('the gate is asked only once the caller is allowed', async () => {
    const gate = vi.fn(closed)

    await expect(
      runRoute(
        adminRoute(() => Promise.resolve('done')),
        caller,
        notAdmin,
        {},
        gate,
      ),
    ).resolves.toMatchObject({ code: 'NOT_ALLOWED' })
    expect(gate).not.toHaveBeenCalled()
  })

  test('a route open to anyone passes the gate too', async () => {
    const run = vi.fn(() => Promise.resolve('done'))

    await expect(
      runRoute({ access: 'anyone', run }, caller, notAdmin, {}, closed),
    ).resolves.toMatchObject({ code: 'AI_WRITES_OFF' })
    expect(run).not.toHaveBeenCalled()
  })
})
