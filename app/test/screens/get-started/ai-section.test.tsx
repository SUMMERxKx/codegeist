import React from 'react'
import { describe, expect, test } from 'vitest'
import { AiSection } from '../../../src/screens/get-started/ai-section'
import { fakeBackend, never } from '../backend'
import { fire, ofType, renderScreen, textOf, titlesOf } from '../ui-kit'

const toggle = (doc: Parameters<typeof ofType>[0]) => ofType(doc, 'Toggle')[0]

const setting = (allowed: boolean) => fakeBackend({ getAiWrites: { ok: true, value: { allowed } } })

describe('AI in Rovo chat', () => {
  test('is off on a new site, says what AI may and may not do, under a visible label', async () => {
    setting(false)

    const doc = await renderScreen(<AiSection />)

    expect(toggle(doc())?.props['isChecked']).toBe(false)
    expect(ofType(doc(), 'Label').map(textOf)).toEqual(['Let AI help prepare handovers'])
    expect(ofType(doc(), 'Label')[0]?.props['labelFor']).toBe(toggle(doc())?.props['id'])
    expect(textOf(doc())).toContain('It never approves, sends back or applies')
    expect(textOf(doc())).toContain('with the reason it gave')
  })

  test('turning it on saves the choice and says AI may now help', async () => {
    const backend = setting(false)
    backend.answer('chooseAiWrites', { ok: true, value: { allowed: true } })
    const doc = await renderScreen(<AiSection />)

    await fire(toggle(doc()), 'onChange', {})

    expect(backend.calls('chooseAiWrites')).toEqual([['chooseAiWrites', { allowed: 'true' }]])
    expect(toggle(doc())?.props['isChecked']).toBe(true)
    expect(textOf(doc())).toContain('Saved. AI may now help prepare handovers.')
  })

  test('turning it off saves the choice and says AI may only answer questions', async () => {
    const backend = setting(true)
    backend.answer('chooseAiWrites', { ok: true, value: { allowed: false } })
    const doc = await renderScreen(<AiSection />)

    await fire(toggle(doc()), 'onChange', {})

    expect(backend.calls('chooseAiWrites')).toEqual([['chooseAiWrites', { allowed: 'false' }]])
    expect(textOf(doc())).toContain('Saved. AI may only answer questions about handovers.')
  })

  test('the switch waits for the answer before it can be changed again', async () => {
    const backend = setting(false)
    backend.answer('chooseAiWrites', never)
    const doc = await renderScreen(<AiSection />)

    await fire(toggle(doc()), 'onChange', {})

    expect(toggle(doc())?.props['isDisabled']).toBe(true)
  })

  test('a choice that was not saved says why, and the switch keeps its place', async () => {
    const backend = setting(false)
    backend.answer('chooseAiWrites', { ok: false, code: 'NOT_ALLOWED' })
    const doc = await renderScreen(<AiSection />)

    await fire(toggle(doc()), 'onChange', {})

    expect(titlesOf(doc(), 'SectionMessage')).toEqual(['The AI setting was not saved'])
    expect(toggle(doc())?.props['isChecked']).toBe(false)
  })

  test('a setting that could not be read says why and offers no switch', async () => {
    fakeBackend({ getAiWrites: { ok: false, code: 'SCHEMA_NOT_READY' } })

    const doc = await renderScreen(<AiSection />)

    expect(titlesOf(doc(), 'SectionMessage')).toEqual(['Handover could not read the AI setting'])
    expect(toggle(doc())).toBeUndefined()
  })

  test('shows it is loading until the setting is read', async () => {
    fakeBackend({ getAiWrites: never })

    const doc = await renderScreen(<AiSection />)

    expect(ofType(doc(), 'Spinner')).toHaveLength(1)
  })
})
