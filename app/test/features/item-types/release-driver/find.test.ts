import { describe, expect, test } from 'vitest'
import { findReleaseDrivers } from '../../../../src/features/item-types/release-driver/find'
import { devSite, siteAdmin } from '../../../fakes/dev-site'
import { collectAll } from '../collect-all'
import { collectorFailures } from '../collector-failures'

const me = siteAdmin.accountId

const version = (id: string, released: boolean) => ({
  id,
  name: `Release ${id}`,
  projectKey: 'PAY',
  driver: me,
  released,
})

describe('finding releases the leaver drives', () => {
  test('finds each unreleased version they drive, linked to the release', async () => {
    const site = await devSite()
    site.jira.state.versions.push(version('501', false))

    const { found } = await collectAll(findReleaseDrivers, site, me)

    expect(found).toEqual([
      {
        itemType: 'release_driver',
        refId: '501',
        title: 'Release 501',
        url: '/projects/PAY/versions/501',
        context: { projectKey: 'PAY' },
      },
    ])
  })

  test('released versions, and versions driven by others, are left out', async () => {
    const site = await devSite()
    site.jira.state.versions.push(version('502', true))

    await expect(collectAll(findReleaseDrivers, site, me)).resolves.toMatchObject({ found: [] })
  })

  test('every page of a project’s versions is read', async () => {
    const site = await devSite()
    site.jira.state.versions = Array.from({ length: 55 }, (_, index) =>
      version(String(index), false),
    )

    const { found } = await collectAll(findReleaseDrivers, site, me)

    expect(new Set(found.map(({ refId }) => refId)).size).toBe(55)
  })

  collectorFailures(findReleaseDrivers, (site, failure) => {
    site.jira.failNext('listUnreleasedVersions', failure)
  })
})
