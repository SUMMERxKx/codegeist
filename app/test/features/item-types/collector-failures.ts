import { expect, test } from 'vitest'
import type { Collector } from '../../../src/features/item-types/collector'
import { devSite, siteAdmin, type DevSite } from '../../fakes/dev-site'
import { rateLimitSeconds, type Failure } from '../../fakes/failures'
import { collectAll } from './collect-all'

export const collectorFailures = (
  collector: Collector<unknown>,
  fail: (site: DevSite, failure: Failure) => void,
): void => {
  test('a 404 is passed on for the scan to name as not searched, never read as nothing found', async () => {
    const site = await devSite()
    fail(site, 'not-visible')

    await expect(collectAll(collector, site, siteAdmin.accountId)).rejects.toMatchObject({
      code: 'NOT_VISIBLE',
    })
  })

  test('a 429 is passed on with its wait, for the step runner to pause on', async () => {
    const site = await devSite()
    fail(site, 'rate-limited')

    await expect(collectAll(collector, site, siteAdmin.accountId)).rejects.toMatchObject({
      code: 'RATE_LIMITED',
      retryAfterSeconds: rateLimitSeconds,
    })
  })
}
