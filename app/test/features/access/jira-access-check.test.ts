import { describe, expect, test, vi } from 'vitest'
import { jiraAccessCheck } from '../../../src/features/access/jira-access-check'
import { runRoute, type Route } from '../../../src/shared/pipeline'
import { devSite, siteAdmin } from '../../fakes/dev-site'

const adminRoute = (): Route<string> & { run: ReturnType<typeof vi.fn> } => ({
  access: 'admin',
  run: vi.fn(() => Promise.resolve('done')),
})

describe('access check through Jira', () => {
  test('a Jira admin may call an admin route', async () => {
    const { jira } = await devSite()

    await expect(runRoute(adminRoute(), siteAdmin, jiraAccessCheck(jira))).resolves.toEqual({
      ok: true,
      value: 'done',
    })
  })

  test('a caller without Administer Jira is refused and nothing runs', async () => {
    const { jira } = await devSite()
    jira.state.globalPermissions = []
    const route = adminRoute()

    await expect(runRoute(route, siteAdmin, jiraAccessCheck(jira))).resolves.toEqual({
      ok: false,
      code: 'NOT_ALLOWED',
    })
    expect(route.run).not.toHaveBeenCalled()
  })

  test('the check asks Jira on every call, so a removed permission stops the next call', async () => {
    const { jira } = await devSite()
    const check = jiraAccessCheck(jira)
    const route = adminRoute()

    await runRoute(route, siteAdmin, check)
    jira.state.globalPermissions = []
    await runRoute(route, siteAdmin, check)

    expect(route.run).toHaveBeenCalledTimes(1)
  })

  test('Jira rate limiting the check is reported, not taken as a refusal', async () => {
    const { jira } = await devSite()
    jira.failNext('hasGlobalPermission', 'rate-limited')

    await expect(runRoute(adminRoute(), siteAdmin, jiraAccessCheck(jira))).resolves.toEqual({
      ok: false,
      code: 'RATE_LIMITED',
      retryAfterSeconds: 30,
    })
  })

  test('consent needed for the check reaches Forge so it can ask the person', async () => {
    const { jira } = await devSite()
    jira.failNext('hasGlobalPermission', 'consent-required')

    await expect(runRoute(adminRoute(), siteAdmin, jiraAccessCheck(jira))).rejects.toMatchObject({
      name: 'NEEDS_AUTHENTICATION_ERR',
    })
  })
})
