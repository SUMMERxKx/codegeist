import React from 'react'
import { describe, expect, test } from 'vitest'
import { PageSpaceSection } from '../../../src/screens/get-started/page-space-section'
import { fakeBackend, never } from '../backend'
import { choose, ofType, press, renderScreen, textOf, titlesOf, withText } from '../ui-kit'

const itOperations = { id: '98305', key: 'IT', name: 'IT Operations' }
const payments = { id: '98306', key: 'PAY', name: 'Payments team' }

const spaces = (chosen: typeof itOperations | null = null) =>
  fakeBackend({ getPageSpaces: { ok: true, value: { spaces: [itOperations, payments], chosen } } })

const select = (doc: Parameters<typeof ofType>[0]) => ofType(doc, 'Select')[0]
const saveButton = (doc: Parameters<typeof ofType>[0]) => withText(doc, 'Button', 'Save')

describe('Where handover pages go', () => {
  test('offers every space the caller can see, by name and key, under a visible label', async () => {
    spaces()

    const doc = await renderScreen(<PageSpaceSection />)

    expect(select(doc())?.props['options']).toEqual([
      { label: 'IT Operations (IT)', value: '98305' },
      { label: 'Payments team (PAY)', value: '98306' },
    ])
    expect(ofType(doc(), 'Label').map(textOf)).toEqual(['Space for handover pages'])
    expect(saveButton(doc())?.props['isDisabled']).toBe(true)
  })

  test('the saved space is shown as chosen', async () => {
    spaces(itOperations)

    const doc = await renderScreen(<PageSpaceSection />)

    expect(select(doc())?.props['value']).toEqual({ label: 'IT Operations (IT)', value: '98305' })
  })

  test('choosing a space and saving sends its id and says where pages go', async () => {
    const backend = spaces()
    backend.answer('choosePageSpace', { ok: true, value: payments })
    const doc = await renderScreen(<PageSpaceSection />)

    await choose(select(doc()), { label: 'Payments team (PAY)', value: '98306' })
    await press(saveButton(doc()))

    expect(backend.calls('choosePageSpace')).toEqual([['choosePageSpace', { spaceId: '98306' }]])
    expect(textOf(doc())).toContain('Saved. Handover pages go to Payments team (PAY).')
  })

  test('a space that could not be saved says why', async () => {
    const backend = spaces()
    backend.answer('choosePageSpace', { ok: false, code: 'NOT_VISIBLE' })
    const doc = await renderScreen(<PageSpaceSection />)

    await choose(select(doc()), { label: 'IT Operations (IT)', value: '98305' })
    await press(saveButton(doc()))

    expect(titlesOf(doc(), 'SectionMessage')).toEqual(['The space was not saved'])
    expect(textOf(doc())).toContain('The product answered "not found"')
  })

  test('Save waits for the answer before it can be pressed again', async () => {
    const backend = spaces()
    backend.answer('choosePageSpace', never)
    const doc = await renderScreen(<PageSpaceSection />)

    await choose(select(doc()), { label: 'IT Operations (IT)', value: '98305' })
    await press(saveButton(doc()))

    expect(saveButton(doc())?.props['isDisabled']).toBe(true)
  })

  test('clearing the choice disables Save', async () => {
    spaces(itOperations)
    const doc = await renderScreen(<PageSpaceSection />)

    await choose(select(doc()), null)

    expect(saveButton(doc())?.props['isDisabled']).toBe(true)
  })

  test('a site with no space says what to do', async () => {
    fakeBackend({ getPageSpaces: { ok: true, value: { spaces: [], chosen: null } } })

    const doc = await renderScreen(<PageSpaceSection />)

    expect(ofType(doc(), 'Select')).toHaveLength(0)
    expect(textOf(doc())).toContain('Create a space in Confluence')
  })

  test('spaces that could not be listed say why, and Try again asks again', async () => {
    const backend = spaces()
    backend.answer('getPageSpaces', { ok: false, code: 'RATE_LIMITED' })
    const doc = await renderScreen(<PageSpaceSection />)
    expect(textOf(doc())).toContain('Atlassian asked Handover to slow down')

    await press(withText(doc(), 'Button', 'Try again'))

    expect(backend.calls('getPageSpaces')).toHaveLength(2)
    expect(ofType(doc(), 'Select')).toHaveLength(1)
  })
})
