import React from 'react'
import { describe, expect, test } from 'vitest'
import { HandoverApp } from '../../../src/screens/handover/handover-app'
import { fakeBackend } from '../backend'
import { press, renderScreen, textOf, titlesOf, withText } from '../ui-kit'
import { openAt } from '../ui-kit-bridge'
import { handover, itemsFor, ok, refused, scannedPlan } from './answers'

describe('the Handover page', () => {
  test('opens on starting a handover and the list of handovers', async () => {
    openAt('/')
    fakeBackend({
      getViewer: ok({ role: 'admin' }),
      listHandovers: ok({ handovers: [], people: {} }),
    })

    const doc = await renderScreen(<HandoverApp />)

    expect(textOf(doc())).toContain('Find what a leaver owns, choose who takes it')
    expect(textOf(doc())).toContain('Who is leaving?')
    expect(textOf(doc())).toContain('All handovers')
  })

  test('a path it does not know opens the start page', async () => {
    openAt('/nowhere')
    fakeBackend({
      getViewer: ok({ role: 'admin' }),
      listHandovers: ok({ handovers: [], people: {} }),
    })

    const doc = await renderScreen(<HandoverApp />)

    expect(textOf(doc())).toContain('Who is leaving?')
  })

  test('opening a handover from the list goes to its plan', async () => {
    const history = openAt('/')
    fakeBackend({
      getViewer: ok({ role: 'admin' }),
      listHandovers: ok({ handovers: [{ ...handover, items: 12 }], people: {} }),
      getPlan: ok(scannedPlan),
      listItems: itemsFor,
    })
    const doc = await renderScreen(<HandoverApp />)

    await press(withText(doc(), 'Button', 'Open'))

    expect(history.location.pathname).toBe(`/handover/${handover.id}`)
    expect(textOf(doc())).toContain('HO-4 Priya Shah')
  })

  test('someone without Prepare handovers is told who to ask, and offered nothing to start', async () => {
    openAt('/')
    const backend = fakeBackend({ getViewer: refused('NOT_ALLOWED') })

    const doc = await renderScreen(<HandoverApp />)

    expect(titlesOf(doc(), 'SectionMessage')).toEqual(['You cannot prepare handovers yet'])
    expect(textOf(doc())).toContain('grant you Prepare handovers in Jira’s Global permissions')
    expect(textOf(doc())).not.toContain('Who is leaving?')
    expect(backend.calls('listHandovers')).toEqual([])
  })

  test('a preparer is told what they do and what the admin does, and sees only their handovers', async () => {
    openAt('/')
    fakeBackend({
      getViewer: ok({ role: 'preparer' }),
      listHandovers: ok({ handovers: [], people: {} }),
    })

    const doc = await renderScreen(<HandoverApp />)

    expect(textOf(doc())).toContain('You prepare: find what a leaver owns')
    expect(textOf(doc())).toContain('Who is leaving?')
    expect(textOf(doc())).toContain('Your handovers')
    expect(textOf(doc())).not.toContain('All handovers')
  })

  test('a Jira admin is not shown the preparer’s explanation', async () => {
    openAt('/')
    fakeBackend({
      getViewer: ok({ role: 'admin' }),
      listHandovers: ok({ handovers: [], people: {} }),
    })

    const doc = await renderScreen(<HandoverApp />)

    expect(textOf(doc())).not.toContain('You prepare:')
  })

  test('when the role cannot be checked it says so, and Try again checks again', async () => {
    openAt('/')
    const backend = fakeBackend({
      getViewer: ok({ role: 'admin' }),
      listHandovers: ok({ handovers: [], people: {} }),
    })
    backend.answer('getViewer', refused('RATE_LIMITED'))
    const doc = await renderScreen(<HandoverApp />)

    expect(titlesOf(doc(), 'SectionMessage')).toEqual(['Handover could not open'])
    await press(withText(doc(), 'Button', 'Try again'))

    expect(textOf(doc())).toContain('All handovers')
  })
})
