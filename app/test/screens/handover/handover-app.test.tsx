import React from 'react'
import { describe, expect, test } from 'vitest'
import { HandoverApp } from '../../../src/screens/handover/handover-app'
import { fakeBackend } from '../backend'
import { press, renderScreen, textOf, withText } from '../ui-kit'
import { openAt } from '../ui-kit-bridge'
import { handover, itemsFor, ok, scannedPlan } from './answers'

describe('the Handover page', () => {
  test('opens on starting a handover and the list of handovers', async () => {
    openAt('/')
    fakeBackend({ listHandovers: ok([]) })

    const doc = await renderScreen(<HandoverApp />)

    expect(textOf(doc())).toContain('Find what a leaver owns, choose who takes it')
    expect(textOf(doc())).toContain('Who is leaving?')
    expect(textOf(doc())).toContain('All handovers')
  })

  test('a path it does not know opens the start page', async () => {
    openAt('/nowhere')
    fakeBackend({ listHandovers: ok([]) })

    const doc = await renderScreen(<HandoverApp />)

    expect(textOf(doc())).toContain('Who is leaving?')
  })

  test('opening a handover from the list goes to its plan', async () => {
    const history = openAt('/')
    fakeBackend({
      listHandovers: ok([{ ...handover, items: 12 }]),
      getPlan: ok(scannedPlan),
      listItems: itemsFor,
    })
    const doc = await renderScreen(<HandoverApp />)

    await press(withText(doc(), 'Button', 'Open'))

    expect(history.location.pathname).toBe(`/handover/${handover.id}`)
    expect(textOf(doc())).toContain('HO-4 Priya Shah')
  })
})
