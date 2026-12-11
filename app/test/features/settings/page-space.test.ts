import { describe, expect, test } from 'vitest'
import { choosePageSpace, readSpaceChoice } from '../../../src/features/settings/choose-page-space'
import { listPageSpaces } from '../../../src/features/settings/list-page-spaces'
import { readPageSpace } from '../../../src/features/settings/page-space'
import { devSite } from '../../fakes/dev-site'

const itOperations = { id: '98305', key: 'IT', name: 'IT Operations' }

describe('where handover pages go', () => {
  test('lists the spaces the caller can see, with no choice made yet', async () => {
    await expect(listPageSpaces(await devSite())).resolves.toEqual({
      spaces: [itOperations, { id: '98306', key: 'PAY', name: 'Payments team' }],
      chosen: null,
    })
  })

  test('a chosen space is saved as a setting and listed as chosen', async () => {
    const site = await devSite()

    await expect(choosePageSpace(site, { spaceId: '98305' })).resolves.toEqual(itOperations)

    expect(site.settings.state['setting:page-space']).toEqual(itOperations)
    await expect(listPageSpaces(site)).resolves.toMatchObject({ chosen: itOperations })
  })

  test('a space the caller cannot see is refused and nothing is saved', async () => {
    const site = await devSite()

    await expect(choosePageSpace(site, { spaceId: '1' })).rejects.toMatchObject({
      code: 'NOT_VISIBLE',
    })
    expect(site.settings.state['setting:page-space']).toBeUndefined()
  })

  test('Confluence failing to list spaces is reported, not taken as an empty list', async () => {
    const site = await devSite()
    site.confluence.failNext('listSpaces', 'unavailable')

    await expect(listPageSpaces(site)).rejects.toMatchObject({ code: 'PRODUCT_UNAVAILABLE' })
  })

  test.each([undefined, null, {}, { spaceId: 98305 }, { spaceId: '' }])(
    'a choice that is not a space id is invalid input: %j',
    (payload) => {
      expect(() => readSpaceChoice(payload)).toThrow(
        expect.objectContaining({ code: 'INVALID_INPUT' }),
      )
    },
  )

  test('a space id is read from the payload', () => {
    expect(readSpaceChoice({ spaceId: '98305', extra: true })).toEqual({ spaceId: '98305' })
  })

  test.each([42, 'IT', { id: '1', key: 'IT' }, null])(
    'a stored value that is not a space reads as no choice: %j',
    async (stored) => {
      const site = await devSite()
      site.settings.state['setting:page-space'] = stored

      await expect(readPageSpace(site.settings)).resolves.toBeNull()
    },
  )
})
