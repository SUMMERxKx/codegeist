import React from 'react'
import { describe, expect, test } from 'vitest'
import { GetStarted } from '../../../src/screens/get-started/get-started'
import { checkLabels, notAdminWords } from '../../../src/screens/ui/messages'
import { fakeBackend, never } from '../backend'
import { noSample, readySite } from './answers'
import { ofType, press, renderScreen, textOf } from '../ui-kit'

const site = () =>
  fakeBackend({
    getReadiness: { ok: true, value: readySite },
    getPageSpaces: { ok: true, value: { spaces: [], chosen: null } },
    getSample: { ok: true, value: noSample },
    getAiWrites: { ok: true, value: { allowed: false } },
  })

const lozenges = (doc: Parameters<typeof textOf>[0]) =>
  ofType(doc, 'Lozenge').map((lozenge) => ({
    appearance: lozenge.props['appearance'],
    text: textOf(lozenge),
  }))

describe('Get started screen', () => {
  test('asks the backend for readiness once when it opens', async () => {
    const backend = site()

    await renderScreen(<GetStarted />)

    expect(backend.calls('getReadiness')).toEqual([['getReadiness', undefined]])
  })

  test('a ready site shows six green rows, each with its reason', async () => {
    site()

    const doc = await renderScreen(<GetStarted />)

    expect(lozenges(doc())).toEqual(Array(6).fill({ appearance: 'success', text: 'Ready' }))
    for (const label of Object.values(checkLabels)) expect(textOf(doc())).toContain(label)
    expect(textOf(doc())).toContain('IT Help (ITH)')
    expect(textOf(doc())).toContain('2 other active people')
  })

  test('a ready site goes on to where pages go and the sample, in that order', async () => {
    site()

    const doc = await renderScreen(<GetStarted />)

    const headings = ofType(doc(), 'Heading').map(textOf)
    expect(headings).toEqual([
      'Get started with Handover',
      '1. Is this site ready?',
      '2. Where handover pages go',
      '3. Try it on yourself',
      '4. Who prepares handovers',
      '5. AI in Rovo chat',
    ])
  })

  test('says who prepares handovers and links to where the permission is granted', async () => {
    site()

    const doc = await renderScreen(<GetStarted />)

    expect(textOf(doc())).toContain('People with the Prepare handovers permission start handovers')
    expect(ofType(doc(), 'Link').map((link) => [textOf(link), link.props['href']])).toContainEqual([
      'Open Global permissions',
      '/secure/admin/GlobalPermissions!default.jspa',
    ])
  })

  test('a row to act on is amber and says what to do', async () => {
    const backend = site()
    backend.answer('getReadiness', {
      ok: true,
      value: {
        ...readySite,
        confluence: { state: 'attention', reason: 'NOT_CONNECTED', count: 0, names: [] },
      },
    })

    const doc = await renderScreen(<GetStarted />)

    expect(lozenges(doc()).filter((lozenge) => lozenge.appearance === 'moved')).toEqual([
      { appearance: 'moved', text: 'Check' },
    ])
    expect(textOf(doc())).toContain('Install Handover in Confluence on this site')
  })

  test('a row whose check failed shows the words for its error code', async () => {
    const backend = site()
    backend.answer('getReadiness', {
      ok: true,
      value: {
        ...readySite,
        otherUsers: {
          state: 'attention',
          reason: 'FAILED',
          code: 'RATE_LIMITED',
          count: 0,
          names: [],
        },
      },
    })

    const doc = await renderScreen(<GetStarted />)

    expect(textOf(doc())).toContain('Atlassian asked Handover to slow down')
  })

  test.each([
    [
      'NOT_ALLOWED',
      'Teamwork Graph refused Handover. An organization admin may need to approve its access.',
    ],
    ['PRODUCT_UNAVAILABLE', 'Teamwork Graph did not answer.'],
  ] as const)(
    'Teamwork Graph failing with %s says suggestions go on without shared teams',
    async (code, words) => {
      const backend = site()
      backend.answer('getReadiness', {
        ok: true,
        value: {
          ...readySite,
          teamworkGraph: { state: 'attention', reason: 'FAILED', code, count: 0, names: [] },
        },
      })

      const doc = await renderScreen(<GetStarted />)

      expect(textOf(doc())).toContain(
        `${words} Suggestions use Jira and Confluence history, then the default successor, without shared teams.`,
      )
    },
  )

  test('Teamwork Graph that knows no team says suggestions go on without shared teams', async () => {
    const backend = site()
    backend.answer('getReadiness', {
      ok: true,
      value: {
        ...readySite,
        teamworkGraph: { state: 'attention', reason: 'NO_TEAMS', count: 0, names: [] },
      },
    })

    const doc = await renderScreen(<GetStarted />)

    const row = ofType(doc(), 'Stack').find(
      (candidate) =>
        candidate.props['alignInline'] === 'start' &&
        textOf(candidate).includes('It answered, but knows no team you are in.'),
    )
    expect(row?.props['alignInline']).toBe('start')
    if (!row) throw new Error('No Teamwork Graph readiness row')
    expect(ofType(row, 'Lozenge').map(textOf)).toEqual(['Check'])
    expect(textOf(doc())).toContain('It answered, but knows no team you are in.')
    expect(textOf(doc())).toContain('without shared teams.')
  })

  test('a caller who is not a Jira admin sees only that row, amber, and nothing more is asked', async () => {
    const backend = site()
    backend.answer('getReadiness', { ok: false, code: 'NOT_ALLOWED' })

    const doc = await renderScreen(<GetStarted />)

    expect(lozenges(doc())).toEqual([{ appearance: 'moved', text: 'Check' }])
    expect(textOf(doc())).toContain(notAdminWords)
    expect(textOf(doc())).not.toContain(checkLabels.database)
    expect(backend.call.mock.calls.map(([key]) => key)).toEqual(['getReadiness'])
  })

  test('a failed call shows why, and Try again asks once more', async () => {
    const backend = site()
    backend.answer('getReadiness', { ok: false, code: 'PRODUCT_UNAVAILABLE' })
    const doc = await renderScreen(<GetStarted />)
    expect(ofType(doc(), 'SectionMessage')).toHaveLength(1)
    expect(textOf(doc())).toContain('The product did not answer')

    await press(ofType(doc(), 'Button')[0])

    expect(backend.calls('getReadiness')).toHaveLength(2)
    expect(textOf(doc())).not.toContain('The product did not answer')
    expect(lozenges(doc())).toHaveLength(6)
  })

  test('a call that never reaches the backend is shown as an error, not an endless spinner', async () => {
    const backend = site()
    backend.answer('getReadiness', () => Promise.reject(new Error('network')))

    const doc = await renderScreen(<GetStarted />)

    expect(ofType(doc(), 'Spinner')).toHaveLength(0)
    expect(textOf(doc())).toContain('Something went wrong')
  })

  test('shows a spinner while the site is being checked', async () => {
    const backend = site()
    backend.answer('getReadiness', never)

    const doc = await renderScreen(<GetStarted />)

    expect(ofType(doc(), 'Spinner')).toHaveLength(1)
  })
})
