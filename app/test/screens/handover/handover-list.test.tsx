import React from 'react'
import { describe, expect, test, vi } from 'vitest'
import { HandoverList } from '../../../src/screens/handover/handover-list'
import { fakeBackend } from '../backend'
import { ofType, press, renderScreen, textOf, withText, titlesOf, type ForgeDoc } from '../ui-kit'
import { handover, ok, people, refused, sam } from './answers'

const listed = [
  { ...handover, id: '1', number: 5, leaverName: 'Tom Reed', status: 'scanning', items: 0 },
  { ...handover, id: '2', number: 4, items: 12 },
  { ...handover, id: '3', number: 3, leaverName: null, status: 'cancelled', items: 2 },
]

const answer = (handovers: unknown[]) => ok({ handovers, people })

const headings = (doc: Parameters<typeof textOf>[0]) =>
  ofType(doc, 'Heading').map((heading) => textOf(heading))

describe('the handovers list for a Jira admin', () => {
  test('with none yet, says how to start one', async () => {
    fakeBackend({ listHandovers: answer([]) })

    const doc = await renderScreen(<HandoverList role="admin" onOpen={vi.fn()} />)

    expect(ofType(doc(), 'EmptyState')[0]?.props).toMatchObject({
      header: 'No handovers yet',
      description: expect.stringContaining(
        'open Jira settings (the gear), Marketplace apps, then Handover under Apps in the left menu.',
      ) as unknown,
    })
  })

  test('lists each handover by number and leaver, with its status and item count', async () => {
    fakeBackend({ listHandovers: answer(listed) })

    const doc = await renderScreen(<HandoverList role="admin" onOpen={vi.fn()} />)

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
    fakeBackend({ listHandovers: answer(listed) })
    const onOpen = vi.fn()
    const doc = await renderScreen(<HandoverList role="admin" onOpen={onOpen} />)

    await press(withText(doc(), 'Button', 'Resume scan'))
    await press(ofType(doc(), 'Button').filter((button) => textOf(button) === 'Open')[1])

    expect(onOpen.mock.calls).toEqual([['1'], ['3']])
  })

  test('a failed list says so, and Try again lists again', async () => {
    const backend = fakeBackend({ listHandovers: answer([]) })
    backend.answer('listHandovers', refused('PRODUCT_UNAVAILABLE'))
    const doc = await renderScreen(<HandoverList role="admin" onOpen={vi.fn()} />)

    expect(titlesOf(doc(), 'SectionMessage')).toContain('Handover could not list handovers')
    await press(withText(doc(), 'Button', 'Try again'))

    expect(ofType(doc(), 'EmptyState')).toHaveLength(1)
  })

  test('every handover names who prepares it', async () => {
    fakeBackend({ listHandovers: answer(listed) })

    const doc = await renderScreen(<HandoverList role="admin" onOpen={vi.fn()} />)

    expect(headings(doc())).toEqual(['All handovers'])
    expect(textOf(doc())).toContain('Ines Garcia')
  })

  test('plans waiting for approval come first, each with Review', async () => {
    fakeBackend({
      listHandovers: answer([
        { ...handover, id: '8', number: 8, status: 'waiting', preparedBy: sam, items: 3 },
        ...listed,
      ]),
    })
    const onOpen = vi.fn()
    const doc = await renderScreen(<HandoverList role="admin" onOpen={onOpen} />)

    expect(headings(doc())).toEqual(['Waiting for your approval', 'All handovers'])
    const waitingTable = ofType(doc(), 'DynamicTable')[0] as ForgeDoc
    expect(textOf(waitingTable)).toContain('HO-8 Priya Shah')
    expect(textOf(waitingTable)).toContain('Sam Okafor')
    await press(withText(doc(), 'Button', 'Review'))

    expect(onOpen.mock.calls).toEqual([['8']])
  })
})

describe('the handovers list for a preparer', () => {
  test('is headed as their own, with no approval list, and a waiting plan opens as Open', async () => {
    fakeBackend({
      listHandovers: answer([
        { ...handover, id: '8', number: 8, status: 'waiting', preparedBy: sam, items: 3 },
      ]),
    })

    const doc = await renderScreen(<HandoverList role="preparer" onOpen={vi.fn()} />)

    expect(headings(doc())).toEqual(['Your handovers'])
    expect(withText(doc(), 'Button', 'Open')).toBeDefined()
    expect(ofType(doc(), 'Button').map((button) => textOf(button))).not.toContain('Review')
  })

  test('with none yet, says how to start one without pointing at admin settings', async () => {
    fakeBackend({ listHandovers: answer([]) })

    const doc = await renderScreen(<HandoverList role="preparer" onOpen={vi.fn()} />)

    const [empty] = ofType(doc(), 'EmptyState')
    expect(empty?.props).toMatchObject({ header: 'No handovers yet' })
    expect(String(empty?.props.description)).not.toContain('Jira settings')
  })
})
