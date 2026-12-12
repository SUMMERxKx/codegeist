import { describe, expect, test, vi } from 'vitest'
import { jiraAccessCheck } from '../../../src/features/access/jira-access-check'
import type { AppPermissionKey } from '../../../src/platform/atlassian/jira/jira-port'
import { runRoute, type Access, type Route } from '../../../src/shared/pipeline'
import { devSite, siteAdmin } from '../../fakes/dev-site'

const prepareKey: AppPermissionKey =
  'ari:cloud:ecosystem::extension/app-1/env-1/static/prepare-handovers'

const routeFor = (access: Access): Route<string> & { run: ReturnType<typeof vi.fn> } => ({
  access,
  run: vi.fn(() => Promise.resolve('done')),
})

const call = (route: Route<string>, jira: Awaited<ReturnType<typeof devSite>>['jira']) =>
  runRoute(route, siteAdmin.accountId, jiraAccessCheck(jira, prepareKey))

describe('access check through Jira', () => {
  test('a Jira admin may call an admin route', async () => {
    const { jira } = await devSite()

    await expect(call(routeFor('admin'), jira)).resolves.toEqual({ ok: true, value: 'done' })
  })

  test('a caller without Administer Jira is refused and nothing runs', async () => {
    const { jira } = await devSite()
    jira.state.globalPermissions = []
    const route = routeFor('admin')

    await expect(call(route, jira)).resolves.toEqual({ ok: false, code: 'NOT_ALLOWED' })
    expect(route.run).not.toHaveBeenCalled()
  })

  test('Prepare handovers is asked for by the key of this app copy and environment', async () => {
    const { jira } = await devSite()
    jira.state.globalPermissions = [prepareKey]
    const route = routeFor('preparer')

    await expect(call(route, jira)).resolves.toEqual({ ok: true, value: 'done' })
    expect(route.run).toHaveBeenCalledWith(
      { accountId: siteAdmin.accountId, role: 'preparer' },
      undefined,
    )
  })

  test('Prepare handovers from another app copy or environment does not count', async () => {
    const { jira } = await devSite()
    jira.state.globalPermissions = [
      'ari:cloud:ecosystem::extension/app-1/env-2/static/prepare-handovers',
    ]

    await expect(call(routeFor('preparer'), jira)).resolves.toEqual({
      ok: false,
      code: 'NOT_ALLOWED',
    })
  })

  test('Prepare handovers never opens an admin route', async () => {
    const { jira } = await devSite()
    jira.state.globalPermissions = [prepareKey]
    const route = routeFor('admin')

    await expect(call(route, jira)).resolves.toEqual({ ok: false, code: 'NOT_ALLOWED' })
    expect(route.run).not.toHaveBeenCalled()
  })

  test('the check asks Jira on every call, so a removed permission stops the next call', async () => {
    const { jira } = await devSite()
    jira.state.globalPermissions = [prepareKey]
    const route = routeFor('preparer')

    await call(route, jira)
    jira.state.globalPermissions = []
    await expect(call(route, jira)).resolves.toEqual({ ok: false, code: 'NOT_ALLOWED' })

    expect(route.run).toHaveBeenCalledTimes(1)
  })

  test('Jira rate limiting the check is reported, not taken as a refusal', async () => {
    const { jira } = await devSite()
    jira.failNext('hasGlobalPermission', 'rate-limited')

    await expect(call(routeFor('admin'), jira)).resolves.toEqual({
      ok: false,
      code: 'RATE_LIMITED',
      retryAfterSeconds: 30,
    })
  })

  test('consent needed for the check reaches Forge so it can ask the person', async () => {
    const { jira } = await devSite()
    jira.failNext('hasGlobalPermission', 'consent-required')

    await expect(call(routeFor('admin'), jira)).rejects.toMatchObject({
      name: 'NEEDS_AUTHENTICATION_ERR',
    })
  })
})
