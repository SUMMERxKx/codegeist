import React, { act } from 'react'
import { describe, expect, test } from 'vitest'
import { HandoverApp } from '../../../src/screens/handover/handover-app'
import type { Step } from '../../../src/shared/step'
import { fakeBackend, never } from '../backend'
import { ofType, press, renderScreen, textOf, titlesOf, withText, type ForgeDoc } from '../ui-kit'
import { openAt } from '../ui-kit-bridge'
import { ana, bo, handover, itemsFor, jiraItems, ok, refused, sam, scannedPlan } from './answers'

const unsuggestedPlan = { ...scannedPlan, suggest: { finished: false, team: null } }

const openPlan = (defaults: Record<string, unknown>) => {
  openAt(`/handover/${handover.id}`)
  return fakeBackend({ listItems: itemsFor, getPlan: ok(scannedPlan), ...defaults })
}

const step = (value: Step) => ok(value)

const rowOf = (doc: ForgeDoc, title: string) =>
  ofType(doc, 'Row').find((row) => textOf(row).includes(title)) ??
  (() => {
    throw new Error(`No row for ${title}`)
  })()

const cellsOf = (row: ForgeDoc) => ofType(row, 'Cell')

const peopleIn = (cell: ForgeDoc | undefined) =>
  ofType(cell as ForgeDoc, 'User').map((user) => user.props['accountId'])

const chipsIn = (cell: ForgeDoc | undefined) =>
  ofType(cell as ForgeDoc, 'Tag').map((tag) => tag.props['text'])

describe('suggested successors in the plan', () => {
  test('the table names the suggested successor and the alternatives as columns', async () => {
    openPlan({})

    const doc = await renderScreen(<HandoverApp />)

    const table = ofType(doc(), 'DynamicTable')[0] as ForgeDoc
    const head = table.children.find((child) => child.props['name'] === 'head') as ForgeDoc
    expect(ofType(head, 'Cell').map((cell) => textOf(cell))).toEqual([
      'Item',
      'Kind',
      'Suggested, and why',
      'Alternatives',
      'Successor',
      'Note',
      'Status',
    ])
  })

  test('each item shows its top suggestion with reason chips naming their source', async () => {
    openPlan({})

    const doc = await renderScreen(<HandoverApp />)

    const [, , suggested] = cellsOf(rowOf(doc(), 'PAY-1 Rotate'))
    expect(peopleIn(suggested)).toEqual([sam])
    expect(chipsIn(suggested)).toEqual(['Commented 2 times · Jira', 'Leads PAY · Jira'])
  })

  test('the alternatives follow, each with its own reasons', async () => {
    openPlan({})

    const doc = await renderScreen(<HandoverApp />)

    const [, , , alternatives] = cellsOf(rowOf(doc(), 'PAY-1 Rotate'))
    expect(peopleIn(alternatives)).toEqual([ana, bo])
    expect(chipsIn(alternatives)).toEqual([
      'Same team as the leaver · Teamwork Graph',
      'Commented once · Jira',
      'Active in PAY lately · Jira',
    ])
  })

  test('an item with no evidence shows the default successor, marked as such', async () => {
    openPlan({})

    const doc = await renderScreen(<HandoverApp />)

    const [, , suggested] = cellsOf(rowOf(doc(), 'Sample: payments API runbook'))
    expect(peopleIn(suggested)).toEqual([ana])
    expect(chipsIn(suggested)).toEqual(['Default successor · Handover'])
  })

  test('an item without any candidate says no strong match, and one that takes nobody says so', async () => {
    openPlan({})

    const doc = await renderScreen(<HandoverApp />)

    expect(textOf(cellsOf(rowOf(doc(), 'Sample Payments API'))[2] as ForgeDoc)).toBe(
      'No strong match',
    )
    expect(textOf(cellsOf(rowOf(doc(), 'ITH-5 Offboarding'))[2] as ForgeDoc)).toBe(
      'No successor needed',
    )
  })

  test('the plan says how suggestions are chosen', async () => {
    openPlan({})

    const doc = await renderScreen(<HandoverApp />)

    expect(textOf(doc())).toContain(
      'Items with no evidence suggest the default successor: the person with the most evidence across this handover.',
    )
  })

  test.each([
    ['none', 'Teamwork Graph knows no team for this leaver'],
    ['unavailable', 'Teamwork Graph did not answer, so suggestions leave out shared teams'],
  ] as const)('a Teamwork Graph that found %s is explained', async (team, words) => {
    openPlan({ getPlan: ok({ ...scannedPlan, suggest: { finished: true, team } }) })

    const doc = await renderScreen(<HandoverApp />)

    expect(textOf(doc())).toContain(words)
  })

  test('a Teamwork Graph that found teams needs no note', async () => {
    openPlan({})

    const doc = await renderScreen(<HandoverApp />)

    expect(textOf(doc())).not.toContain('Teamwork Graph knows no team')
    expect(textOf(doc())).not.toContain('Teamwork Graph did not answer')
  })
})

describe('suggesting after the scan', () => {
  test('a scanned plan without suggestions starts suggesting by itself, then shows them', async () => {
    const backend = openPlan({})
    backend.answer('getPlan', ok(unsuggestedPlan))
    backend.answer(
      'listItems',
      ok({ ...jiraItems, items: jiraItems.items.map((item) => ({ ...item, suggestions: [] })) }),
    )
    let finish: (value: unknown) => void = () => undefined
    backend.answer(
      'suggestHandover',
      step({ state: 'running', done: 3, total: 10 }),
      () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    )
    const doc = await renderScreen(<HandoverApp />)

    expect(backend.calls('suggestHandover')[0]).toEqual([
      'suggestHandover',
      { handoverId: handover.id },
    ])
    expect(ofType(doc(), 'ProgressBar')[0]?.props).toMatchObject({
      value: 3 / 10,
      ariaLabel: '3 of 10 items',
    })
    expect(textOf(doc())).toContain('Suggesting successors: 3 of 10 items.')
    expect(textOf(cellsOf(rowOf(doc(), 'PAY-1 Rotate'))[2] as ForgeDoc)).toBe('Not suggested yet')
    expect(withText(doc(), 'Button', 'Scan again')).toBeUndefined()

    await act(async () => {
      finish(step({ state: 'done', done: 10, total: 10 }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)))

    expect(ofType(doc(), 'ProgressBar')).toEqual([])
    expect(peopleIn(cellsOf(rowOf(doc(), 'PAY-1 Rotate'))[2])).toEqual([sam])
  })

  test('a finished plan asks nothing more of the suggester', async () => {
    const backend = openPlan({})

    await renderScreen(<HandoverApp />)

    expect(backend.calls('suggestHandover')).toEqual([])
  })

  test('a paused suggester says when it carries on', async () => {
    const backend = openPlan({ getPlan: ok(unsuggestedPlan), suggestHandover: never })
    backend.answer('suggestHandover', step({ state: 'paused', until: '2026-12-11T09:31:00Z' }))

    const doc = await renderScreen(<HandoverApp />)

    expect(titlesOf(doc(), 'SectionMessage')).toContain('Suggestions paused for a moment')
    expect(textOf(doc())).toContain('09:31 UTC')
  })

  test('suggesting already running elsewhere says so', async () => {
    const backend = openPlan({ getPlan: ok(unsuggestedPlan), suggestHandover: never })
    backend.answer('suggestHandover', step({ state: 'busy' }))

    const doc = await renderScreen(<HandoverApp />)

    expect(titlesOf(doc(), 'SectionMessage')).toContain('Already suggesting')
  })

  test('stopped suggestions keep what was suggested and offer Try again', async () => {
    const backend = openPlan({ getPlan: ok(unsuggestedPlan), suggestHandover: never })
    backend.answer('suggestHandover', refused('PRODUCT_UNAVAILABLE'))
    const doc = await renderScreen(<HandoverApp />)

    expect(titlesOf(doc(), 'SectionMessage')).toContain('Suggestions stopped')
    expect(textOf(doc())).toContain('The suggestions made so far are kept.')
    await press(withText(doc(), 'Button', 'Try again'))

    expect(backend.calls('suggestHandover')).toHaveLength(2)
  })

  test('suggesting waits for the scan to finish', async () => {
    const backend = openPlan({
      getPlan: ok({ ...unsuggestedPlan, scan: { ...scannedPlan.scan, finished: false } }),
      scanHandover: never,
    })

    await renderScreen(<HandoverApp />)

    expect(backend.calls('suggestHandover')).toEqual([])
  })
})

describe('scanning again', () => {
  test('Scan again restarts the handover, then scans and suggests afresh', async () => {
    const backend = openPlan({ scanAgain: ok({ restarted: true }), scanHandover: never })
    const doc = await renderScreen(<HandoverApp />)
    backend.answer(
      'getPlan',
      ok({ ...unsuggestedPlan, scan: { ...scannedPlan.scan, finished: false } }),
    )

    await press(withText(doc(), 'Button', 'Scan again'))

    expect(backend.calls('scanAgain')).toEqual([['scanAgain', { handoverId: handover.id }]])
    expect(backend.calls('scanHandover')).toHaveLength(1)
    expect(withText(doc(), 'Button', 'Scan again')).toBeUndefined()
  })

  test('Scan again while someone else works on the handover says so and changes nothing', async () => {
    const backend = openPlan({ scanAgain: ok({ restarted: false }) })
    const doc = await renderScreen(<HandoverApp />)

    await press(withText(doc(), 'Button', 'Scan again'))

    expect(titlesOf(doc(), 'SectionMessage')).toContain('Already working on this handover')
    expect(backend.calls('scanHandover')).toEqual([])
  })

  test('Scan again that fails says why', async () => {
    openPlan({ scanAgain: refused('NOT_VISIBLE') })
    const doc = await renderScreen(<HandoverApp />)

    await press(withText(doc(), 'Button', 'Scan again'))

    expect(titlesOf(doc(), 'SectionMessage')).toContain('Handover could not scan again')
  })
})
