import React, { act } from 'react'
import { describe, expect, test, vi } from 'vitest'
import { StartSection } from '../../../src/screens/handover/start-section'
import { searchDelayMs } from '../../../src/screens/ui/use-people-search'
import { fakeBackend } from '../backend'
import {
  ofType,
  press,
  renderScreen,
  textOf,
  withText,
  choose,
  type ForgeDoc,
  titlesOf,
} from '../ui-kit'
import { ok, refused } from './answers'

const people = [
  { accountId: '712020:tom', displayName: 'Tom Reed', email: null, active: false },
  {
    accountId: '712020:tomas',
    displayName: 'Tomas Ruiz',
    email: 'tomas@example.com',
    active: true,
  },
]

const picker = (doc: ForgeDoc) => ofType(doc, 'Select')[0]

const startButton = (doc: ForgeDoc) => withText(doc, 'LoadingButton', 'Start a handover')

const typeInto = async (select: ForgeDoc | undefined, text: string) => {
  const onInputChange = select?.props['onInputChange']
  if (typeof onInputChange !== 'function') throw new Error('Not a searchable select')
  await act(async () => {
    ;(onInputChange as (value: string) => void)(text)
    await new Promise((resolve) => setTimeout(resolve, searchDelayMs + 20))
  })
  await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)))
}

describe('Start a handover', () => {
  test('asks who is leaving, and says deactivated people are found and open handovers reopen', async () => {
    fakeBackend({})

    const doc = await renderScreen(<StartSection onStarted={vi.fn()} />)

    expect(textOf(doc())).toContain('Who is leaving?')
    expect(textOf(doc())).toContain('Finds deactivated people too.')
    expect(textOf(doc())).toContain('it opens instead')
    expect(textOf(doc())).toContain('Deactivate the leaver’s account rather than deleting it')
  })

  test('Start waits until someone is picked', async () => {
    fakeBackend({})

    const doc = await renderScreen(<StartSection onStarted={vi.fn()} />)

    expect(startButton(doc())?.props['isDisabled']).toBe(true)
  })

  test('typing searches people once typing pauses, naming each by email or account id', async () => {
    const backend = fakeBackend({ findPeople: ok(people) })
    const doc = await renderScreen(<StartSection onStarted={vi.fn()} />)

    await typeInto(picker(doc()), 'tom')

    expect(backend.calls('findPeople')).toEqual([['findPeople', { query: 'tom' }]])
    expect(picker(doc())?.props['options']).toEqual([
      { label: 'Tom Reed · 712020:tom (deactivated)', value: '712020:tom' },
      { label: 'Tomas Ruiz · tomas@example.com', value: '712020:tomas' },
    ])
  })

  test('one letter asks nothing and offers no one', async () => {
    const backend = fakeBackend({ findPeople: ok(people) })
    const doc = await renderScreen(<StartSection onStarted={vi.fn()} />)

    await typeInto(picker(doc()), 't')

    expect(backend.calls('findPeople')).toEqual([])
    expect(picker(doc())?.props['options']).toEqual([])
  })

  test('a failed search says so, and offers no one', async () => {
    fakeBackend({ findPeople: refused('RATE_LIMITED') })
    const doc = await renderScreen(<StartSection onStarted={vi.fn()} />)

    await typeInto(picker(doc()), 'tom')

    expect(titlesOf(doc(), 'SectionMessage')).toContain('Handover could not search for people')
    expect(picker(doc())?.props['options']).toEqual([])
  })

  test('Start opens a handover for the person picked, and goes to it', async () => {
    const backend = fakeBackend({
      findPeople: ok(people),
      startHandover: ok({ handoverId: '77', number: 1, created: true, requestKey: null }),
    })
    const onStarted = vi.fn()
    const doc = await renderScreen(<StartSection onStarted={onStarted} />)
    await typeInto(picker(doc()), 'tom')

    await choose(picker(doc()), { label: 'Tom Reed (deactivated)', value: '712020:tom' })
    await press(startButton(doc()))

    expect(backend.calls('startHandover')).toEqual([
      ['startHandover', { leaverAccountId: '712020:tom' }],
    ])
    expect(onStarted).toHaveBeenCalledWith({
      handoverId: '77',
      number: 1,
      created: true,
      requestKey: null,
    })
  })

  test('a refused start says why and stays on the picker', async () => {
    fakeBackend({ findPeople: ok(people), startHandover: refused('INVALID_INPUT') })
    const onStarted = vi.fn()
    const doc = await renderScreen(<StartSection onStarted={onStarted} />)
    await typeInto(picker(doc()), 'tom')
    await choose(picker(doc()), { label: 'Tomas Ruiz', value: '712020:tomas' })

    await press(startButton(doc()))

    expect(titlesOf(doc(), 'SectionMessage')).toContain('The handover was not started')
    expect(onStarted).not.toHaveBeenCalled()
  })

  test('clearing the pick turns Start off again', async () => {
    fakeBackend({ findPeople: ok(people) })
    const doc = await renderScreen(<StartSection onStarted={vi.fn()} />)
    await choose(picker(doc()), { label: 'Tomas Ruiz', value: '712020:tomas' })

    await choose(picker(doc()), null)

    expect(startButton(doc())?.props['isDisabled']).toBe(true)
  })
})
