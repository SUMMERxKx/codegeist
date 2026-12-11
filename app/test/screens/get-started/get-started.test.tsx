import React from 'react'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import type { Readiness } from '../../../src/features/setup/check-readiness'
import { GetStarted } from '../../../src/screens/get-started/get-started'
import { checkLabels, notAdminWords } from '../../../src/screens/ui/messages'
import type { Envelope } from '../../../src/shared/pipeline'
import { ofType, press, renderScreen, textOf } from '../ui-kit'
import { answerInvokes } from '../ui-kit-bridge'

const backend = vi.fn<(functionKey: string, payload: unknown) => Promise<unknown>>()

const readySite: Readiness = {
  confluence: { state: 'ready', reason: 'CONNECTED', count: 0, names: [] },
  teamworkGraph: { state: 'ready', reason: 'ANSWERS', count: 2, names: [] },
  otherUsers: { state: 'ready', reason: 'FOUND', count: 2, names: [] },
  serviceProjects: { state: 'ready', reason: 'FOUND', count: 1, names: ['IT Help (ITH)'] },
  database: { state: 'ready', reason: 'READY', count: 0, names: [] },
}

const answer = (envelope: Envelope<Readiness>) => {
  backend.mockResolvedValueOnce(envelope)
}

const lozenges = (doc: Parameters<typeof textOf>[0]) =>
  ofType(doc, 'Lozenge').map((lozenge) => ({
    appearance: lozenge.props['appearance'],
    text: textOf(lozenge),
  }))

beforeEach(() => {
  backend.mockReset()
  answerInvokes(backend)
})

describe('Get started screen', () => {
  test('asks the backend for readiness once when it opens', async () => {
    answer({ ok: true, value: readySite })

    await renderScreen(<GetStarted />)

    expect(backend).toHaveBeenCalledWith('getReadiness', undefined)
  })

  test('a ready site shows six green rows, each with its reason', async () => {
    answer({ ok: true, value: readySite })

    const doc = await renderScreen(<GetStarted />)

    expect(lozenges(doc())).toEqual(Array(6).fill({ appearance: 'success', text: 'Ready' }))
    for (const label of Object.values(checkLabels)) expect(textOf(doc())).toContain(label)
    expect(textOf(doc())).toContain('IT Help (ITH)')
    expect(textOf(doc())).toContain('2 other active people')
  })

  test('a row to act on is amber and says what to do', async () => {
    answer({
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
    answer({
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

  test('a caller who is not a Jira admin sees only that row, amber', async () => {
    answer({ ok: false, code: 'NOT_ALLOWED' })

    const doc = await renderScreen(<GetStarted />)

    expect(lozenges(doc())).toEqual([{ appearance: 'moved', text: 'Check' }])
    expect(textOf(doc())).toContain(notAdminWords)
    expect(textOf(doc())).not.toContain(checkLabels.database)
  })

  test('a failed call shows why, and Try again asks once more', async () => {
    answer({ ok: false, code: 'PRODUCT_UNAVAILABLE' })
    const doc = await renderScreen(<GetStarted />)
    expect(ofType(doc(), 'SectionMessage')).toHaveLength(1)
    expect(textOf(doc())).toContain('The product did not answer')

    answer({ ok: true, value: readySite })
    await press(ofType(doc(), 'Button')[0])

    expect(backend).toHaveBeenCalledTimes(2)
    expect(ofType(doc(), 'SectionMessage')).toHaveLength(0)
    expect(lozenges(doc())).toHaveLength(6)
  })

  test('a call that never reaches the backend is shown as an error, not an endless spinner', async () => {
    backend.mockRejectedValueOnce(new Error('network'))

    const doc = await renderScreen(<GetStarted />)

    expect(ofType(doc(), 'Spinner')).toHaveLength(0)
    expect(textOf(doc())).toContain('Something went wrong')
  })

  test('shows a spinner while the site is being checked', async () => {
    backend.mockReturnValueOnce(new Promise(() => undefined))

    const doc = await renderScreen(<GetStarted />)

    expect(ofType(doc(), 'Spinner')).toHaveLength(1)
  })
})
