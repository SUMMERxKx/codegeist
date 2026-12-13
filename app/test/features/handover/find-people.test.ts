import { describe, expect, test } from 'vitest'
import {
  findPeople,
  peopleLimit,
  readPeopleQuery,
} from '../../../src/features/handover/find-people'
import { devSite } from '../../fakes/dev-site'

const tom = '712020:aaaaaaaa-0000-4000-8000-000000000004'

describe('finding the leaver', () => {
  test('people are found by part of their name, any case, with their email', async () => {
    const site = await devSite()

    await expect(findPeople(site, { query: 'ana' })).resolves.toEqual([
      {
        accountId: '712020:aaaaaaaa-0000-4000-8000-000000000003',
        displayName: 'Ana Silva',
        email: 'ana@example.com',
        active: true,
      },
    ])
  })

  test('people are found by part of their email too, as the picker says', async () => {
    const site = await devSite()

    await expect(findPeople(site, { query: 'ANA@EXAMPLE' })).resolves.toEqual([
      expect.objectContaining({ displayName: 'Ana Silva' }),
    ])
  })

  test('deactivated people are found too, after active ones', async () => {
    const site = await devSite()
    site.jira.state.users.push({
      accountId: '712020:active-tom',
      displayName: 'Tom Reed',
      email: null,
      accountType: 'atlassian',
      active: true,
    })

    const found = await findPeople(site, { query: 'tom' })

    expect(found.map(({ accountId, active }) => [accountId, active])).toEqual([
      ['712020:active-tom', true],
      [tom, false],
    ])
  })

  test('app and customer accounts are never offered', async () => {
    const site = await devSite()

    await expect(findPeople(site, { query: 'automation' })).resolves.toEqual([])
    await expect(findPeople(site, { query: 'lena' })).resolves.toEqual([])
  })

  test('a query shorter than two letters finds no one and asks Jira nothing', async () => {
    const site = await devSite()
    site.jira.failNext('listUsers', 'rate-limited')

    await expect(findPeople(site, { query: 'a' })).resolves.toEqual([])
  })

  test('a pasted account id finds that one person', async () => {
    const site = await devSite()

    await expect(findPeople(site, { query: tom })).resolves.toEqual([
      { accountId: tom, displayName: 'Tom Reed', email: null, active: false },
    ])
  })

  test('a pasted account id Jira does not show finds no one', async () => {
    const site = await devSite()

    await expect(findPeople(site, { query: '712020:gone' })).resolves.toEqual([])
    await expect(findPeople(site, { query: '0123456789abcdef01234567' })).resolves.toEqual([])
  })

  test('a pasted app account id finds no one', async () => {
    const site = await devSite()

    await expect(
      findPeople(site, { query: '557058:bbbbbbbb-0000-4000-8000-000000000001' }),
    ).resolves.toEqual([])
  })

  test('Jira limiting a pasted id lookup is passed on', async () => {
    const site = await devSite()
    site.jira.failNext('getUser', 'rate-limited')

    await expect(findPeople(site, { query: tom })).rejects.toMatchObject({ code: 'RATE_LIMITED' })
  })

  test(`at most ${String(peopleLimit)} people are offered`, async () => {
    const site = await devSite()
    site.jira.state.users = Array.from({ length: 30 }, (_, index) => ({
      accountId: `712020:p${String(index)}`,
      displayName: `Pat ${String(index).padStart(2, '0')}`,
      email: null,
      accountType: 'atlassian' as const,
      active: true,
    }))

    const found = await findPeople(site, { query: 'pat' })

    expect(found).toHaveLength(peopleLimit)
    expect(found[0]?.displayName).toBe('Pat 00')
  })

  test('the query is trimmed, and must be text of at most 128 characters', () => {
    expect(readPeopleQuery({ query: '  ana ' })).toEqual({ query: 'ana' })
    for (const payload of [null, {}, { query: 3 }, { query: 'x'.repeat(129) }]) {
      expect(() => readPeopleQuery(payload)).toThrow(
        expect.objectContaining({ code: 'INVALID_INPUT' }),
      )
    }
  })
})
