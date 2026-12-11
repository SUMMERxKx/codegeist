import { describe, expect, test } from 'vitest'
import { checkReadiness } from '../../../src/features/setup/check-readiness'
import { summarizeReadiness } from '../../../src/features/setup/summarize-readiness'
import { devSite, siteAdmin } from '../../fakes/dev-site'

describe('readiness summary for the logs', () => {
  test('gives each row its state, reason and count, and never a name', async () => {
    const site = await devSite()
    site.jira.failNext('listUsers', 'rate-limited')

    const summary = summarizeReadiness(await checkReadiness(site, siteAdmin))

    expect(summary).toEqual({
      confluence: 'ready CONNECTED 0',
      teamworkGraph: 'ready ANSWERS 2',
      otherUsers: 'attention FAILED RATE_LIMITED',
      serviceProjects: 'ready FOUND 1',
      database: 'ready READY 0',
    })
    expect(JSON.stringify(summary)).not.toContain('IT Help')
  })
})
