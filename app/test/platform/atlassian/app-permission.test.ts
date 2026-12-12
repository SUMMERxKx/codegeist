import { describe, expect, test, vi } from 'vitest'

const context = vi.hoisted(() => ({
  appAri: { appId: 'a1b2c3d4-0000-4000-8000-000000000001' },
  environmentAri: { environmentId: 'e5f6a7b8-0000-4000-8000-000000000002' },
}))

vi.mock('@forge/api', () => ({ getAppContext: () => context }))

const { prepareHandoversKey } = await import('../../../src/platform/atlassian/app-permission')

describe('the Prepare handovers key', () => {
  test('names this app copy and environment, then the module key from the manifest', () => {
    expect(prepareHandoversKey()).toBe(
      'ari:cloud:ecosystem::extension/a1b2c3d4-0000-4000-8000-000000000001/e5f6a7b8-0000-4000-8000-000000000002/static/prepare-handovers',
    )
  })

  test('is read again on every call, so another environment gets its own key', () => {
    context.environmentAri.environmentId = 'production-env'

    expect(prepareHandoversKey()).toContain('/production-env/static/prepare-handovers')
  })
})
