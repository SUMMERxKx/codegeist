import React from 'react'
import { describe, expect, test, vi } from 'vitest'
import { HandoverList } from '../../../src/screens/handover/handover-list'
import { fakeBackend } from '../backend'
import { ofType, press, renderScreen, textOf, withText, titlesOf } from '../ui-kit'
import { handover, ok, refused } from './answers'

const listed = [
  { ...handover, id: '1', number: 5, leaverName: 'Tom Reed', status: 'scanning', items: 0 },
  { ...handover, id: '2', number: 4, items: 12 },
  { ...handover, id: '3', number: 3, leaverName: null, status: 'cancelled', items: 2 },
]

describe('All handovers', () => {
  test('with none yet, says how to start one', async () => {
    fakeBackend({ listHandovers: ok([]) })

    const doc = await renderScreen(<HandoverList onOpen={vi.fn()} />)

    expect(ofType(doc(), 'EmptyState')[0]?.props).toMatchObject({ header: 'No handovers yet' })
  })

  test('lists each handover by number and leaver, with its status and item count', async () => {
    fakeBackend({ listHandovers: ok(listed) })

    const doc = await renderScreen(<HandoverList onOpen={vi.fn()} />)

    const text = textOf(doc())
    expect(text).toContain('HO-5 Tom Reed')
    expect(text).toContain('HO-4 Priya Shah')
    expect(text).toContain('HO-3 Unnamed account')
    expect(ofType(doc(), 'Lozenge').map((lozenge) => textOf(lozenge))).toEqual([
      'Scanning',
      'Preparing',
      'Cancelled',
    ])
    expect(text).toContain('12')
  })

  test('a scan not yet finished is offered as Resume scan, others as Open', async () => {
    fakeBackend({ listHandovers: ok(listed) })
    const onOpen = vi.fn()
    const doc = await renderScreen(<HandoverList onOpen={onOpen} />)

    await press(withText(doc(), 'Button', 'Resume scan'))
    await press(ofType(doc(), 'Button').filter((button) => textOf(button) === 'Open')[1])

    expect(onOpen.mock.calls).toEqual([['1'], ['3']])
  })

  test('a failed list says so, and Try again lists again', async () => {
    const backend = fakeBackend({ listHandovers: ok([]) })
    backend.answer('listHandovers', refused('PRODUCT_UNAVAILABLE'))
    const doc = await renderScreen(<HandoverList onOpen={vi.fn()} />)

    expect(titlesOf(doc(), 'SectionMessage')).toContain('Handover could not list handovers')
    await press(withText(doc(), 'Button', 'Try again'))

    expect(ofType(doc(), 'EmptyState')).toHaveLength(1)
  })
})
