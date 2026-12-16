import React, { act } from 'react'
import { describe, expect, test } from 'vitest'
import { HandoverApp } from '../../../src/screens/handover/handover-app'
import type { Step } from '../../../src/shared/step'
import { fakeBackend, never } from '../backend'
import { ofType, press, renderScreen, textOf, titlesOf, withText, type ForgeDoc } from '../ui-kit'
import { openAt } from '../ui-kit-bridge'
import { handover, itemsFor, jiraItems, ok, refused, scannedPlan, unscannedPlan } from './answers'

const planPath = `/handover/${handover.id}`

const step = (value: Step) => ok(value)

const openPlan = (defaults: Record<string, unknown>) => {
  const history = openAt(planPath)
  const backend = fakeBackend({ listItems: itemsFor, ...defaults })
  return { history, backend }
}

const tabs = (doc: ForgeDoc) => ofType(doc, 'Tab').map((tab) => textOf(tab))

const lozenges = (doc: ForgeDoc) => ofType(doc, 'Lozenge').map((lozenge) => textOf(lozenge))

describe('a handover’s plan', () => {
  test('shows the handover by number and leaver, with its status', async () => {
    openPlan({ getPlan: ok(scannedPlan) })

    const doc = await renderScreen(<HandoverApp />)

    expect(textOf(ofType(doc(), 'Heading')[0] as ForgeDoc)).toBe('HO-4 Priya Shah')
    expect(lozenges(doc())[0]).toBe('Preparing')
  })

  test('groups what was found by product, each tab with its count', async () => {
    openPlan({ getPlan: ok(scannedPlan) })

    const doc = await renderScreen(<HandoverApp />)

    expect(tabs(doc())).toEqual(['Jira 9', 'Confluence 2', 'Service Management 1', 'Checklist'])
    expect(textOf(doc())).toContain(
      '12 items found: 11 can move automatically, 1 goes on the checklist.',
    )
  })

  test('each item links to where it lives, says its kind, its state and how it moves', async () => {
    const { backend } = openPlan({ getPlan: ok(scannedPlan) })

    const doc = await renderScreen(<HandoverApp />)

    expect(backend.calls('listItems').map(([, payload]) => payload)).toEqual([
      { handoverId: handover.id, product: 'jira' },
      { handoverId: handover.id, product: 'confluence' },
      { handoverId: handover.id, product: 'jsm' },
    ])
    const links = ofType(doc(), 'Link').map((link) => [textOf(link), link.props['href']])
    expect(links).toEqual([
      ['Sample Payments API', '/browse/PAY'],
      ['PAY-1 Rotate the payments API signing key', '/browse/PAY-1'],
      ['ITH-5 Offboarding: Priya Shah', '/browse/ITH-5'],
    ])
    expect(textOf(doc())).toContain('Sample: payments API runbook')
    expect(textOf(doc())).toContain('Component lead, PAY')
    expect(lozenges(doc()).slice(1)).toEqual(['Fix needed', 'Ready', 'Ready', 'Checklist'])
    expect(textOf(doc())).toContain('Moves automatically')
    expect(textOf(doc())).toContain('On the checklist')
  })

  test('a product with nothing found says so instead of an empty table', async () => {
    openPlan({
      getPlan: ok({
        ...scannedPlan,
        products: scannedPlan.products.map((group) =>
          group.product === 'jsm' ? { ...group, total: 0, kinds: [] } : group,
        ),
      }),
    })

    const doc = await renderScreen(<HandoverApp />)

    expect(textOf(doc())).toContain('Nothing found in Service Management.')
  })

  test('a long list loads more items after the last one shown', async () => {
    const { backend } = openPlan({ getPlan: ok(scannedPlan) })
    backend.answer('listItems', ok({ ...jiraItems, next: { itemType: 'work_item', id: '12' } }))
    const doc = await renderScreen(<HandoverApp />)

    await press(withText(doc(), 'Button', 'Load more items'))

    expect(backend.calls('listItems').at(-1)?.[1]).toEqual({
      handoverId: handover.id,
      product: 'jira',
      afterType: 'work_item',
      afterId: '12',
    })
    expect(withText(doc(), 'Button', 'Load more items')).toBeUndefined()
  })

  test('items that fail to load say so, and Try again loads them', async () => {
    const { backend } = openPlan({ getPlan: ok(scannedPlan) })
    backend.answer('listItems', refused('RATE_LIMITED'))
    const doc = await renderScreen(<HandoverApp />)

    expect(titlesOf(doc(), 'SectionMessage')).toContain('Handover could not list these items')
    await press(withText(doc(), 'Button', 'Try again'))

    expect(titlesOf(doc(), 'SectionMessage')).not.toContain('Handover could not list these items')
    expect(textOf(doc())).toContain('PAY-1 Rotate the payments API signing key')
  })

  test('rows the reader cannot see now are counted on every page, never named', async () => {
    const { backend } = openPlan({ getPlan: ok(scannedPlan) })
    const next = { itemType: 'work_item', id: '12' }
    backend.answer('listItems', ok({ ...jiraItems, hidden: 1, next }))
    const doc = await renderScreen(<HandoverApp />)
    expect(textOf(doc())).toContain(
      '1 item here is not shown, because Jira or Confluence does not show it to you now. It still counts in the plan.',
    )

    backend.answer('listItems', ok({ ...jiraItems, items: [], hidden: 2 }))
    await press(withText(doc(), 'Button', 'Load more items'))

    expect(textOf(doc())).toContain('3 items here are not shown')
  })

  test('a next page that fails to load keeps the rows already checked, and Try again asks for it', async () => {
    const { backend } = openPlan({ getPlan: ok(scannedPlan) })
    const next = { itemType: 'work_item', id: '12' }
    backend.answer('listItems', ok({ ...jiraItems, next }))
    const doc = await renderScreen(<HandoverApp />)
    backend.answer('listItems', refused('PRODUCT_UNAVAILABLE'))
    await press(withText(doc(), 'Button', 'Load more items'))

    expect(titlesOf(doc(), 'SectionMessage')).toContain('Handover could not list these items')
    expect(textOf(doc())).toContain('PAY-1 Rotate the payments API signing key')
    await press(withText(doc(), 'Button', 'Try again'))

    expect(backend.calls('listItems').at(-1)?.[1]).toMatchObject({ afterId: '12' })
  })

  test('an unfinished scan resumes by itself on opening, showing progress, then the plan', async () => {
    const { backend } = openPlan({ getPlan: ok(scannedPlan) })
    backend.answer('getPlan', ok(unscannedPlan))
    let finish: (value: unknown) => void = () => undefined
    backend.answer(
      'scanHandover',
      step({ state: 'running', done: 7, total: 12 }),
      () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    )
    const doc = await renderScreen(<HandoverApp />)

    expect(ofType(doc(), 'ProgressBar')[0]?.props).toMatchObject({
      value: 7 / 12,
      ariaLabel: '7 of 12 searches done',
    })
    expect(textOf(doc())).toContain('You can leave this page.')
    await act(async () => {
      finish(step({ state: 'done', done: 12, total: 12 }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)))

    expect(ofType(doc(), 'ProgressBar')).toEqual([])
    expect(tabs(doc())).toEqual(['Jira 9', 'Confluence 2', 'Service Management 1', 'Checklist'])
  })

  test('a finished scan asks nothing more of the scan', async () => {
    const { backend } = openPlan({ getPlan: ok(scannedPlan) })

    await renderScreen(<HandoverApp />)

    expect(backend.calls('scanHandover')).toEqual([])
  })

  test('the scan asks for the handover it shows', async () => {
    const { backend } = openPlan({
      getPlan: ok(unscannedPlan),
      scanHandover: never,
    })

    await renderScreen(<HandoverApp />)

    expect(backend.calls('scanHandover')).toEqual([['scanHandover', { handoverId: handover.id }]])
  })

  test('a paused scan says when it carries on', async () => {
    const { backend } = openPlan({ getPlan: ok(unscannedPlan), scanHandover: never })
    backend.answer('scanHandover', step({ state: 'paused', until: '2026-12-11T09:31:00Z' }))

    const doc = await renderScreen(<HandoverApp />)

    expect(titlesOf(doc(), 'SectionMessage')).toContain('Scan paused for a moment')
    expect(textOf(doc())).toContain('09:31 UTC')
  })

  test('a scan already running elsewhere says so', async () => {
    const { backend } = openPlan({ getPlan: ok(unscannedPlan), scanHandover: never })
    backend.answer('scanHandover', step({ state: 'busy' }))

    const doc = await renderScreen(<HandoverApp />)

    expect(titlesOf(doc(), 'SectionMessage')).toContain('Already scanning')
  })

  test('a stopped scan keeps what was found and offers Try again', async () => {
    const { backend } = openPlan({ getPlan: ok(unscannedPlan), scanHandover: never })
    backend.answer('scanHandover', refused('PRODUCT_UNAVAILABLE'))
    const doc = await renderScreen(<HandoverApp />)

    expect(titlesOf(doc(), 'SectionMessage')).toContain('The scan stopped')
    expect(textOf(doc())).toContain('What was found so far is kept.')
    await press(withText(doc(), 'Button', 'Try again'))

    expect(backend.calls('scanHandover')).toHaveLength(2)
  })

  test('searches that could not run are named, with why, as needing a check by hand', async () => {
    openPlan({
      getPlan: ok({
        ...scannedPlan,
        scan: {
          ...scannedPlan.scan,
          notSearched: [
            { collector: 'filters', reason: 'NOT_VISIBLE' },
            { collector: 'approvals', reason: 'NO_SERVICE_PROJECT' },
          ],
        },
      }),
    })

    const doc = await renderScreen(<HandoverApp />)

    const warning = withText(doc(), 'SectionMessage', 'Check these by hand')
    expect(warning?.props).toMatchObject({
      appearance: 'warning',
      title: 'Some searches could not run',
    })
    expect(textOf(warning as ForgeDoc)).toContain('Filters: Atlassian answered "not found"')
    expect(textOf(warning as ForgeDoc)).toContain(
      'Approvals waiting on them: There is no service project on this site.',
    )
  })

  test('a handover that is not yours, or is gone, says so with no Try again', async () => {
    const { backend } = openPlan({ getPlan: ok(scannedPlan) })
    backend.answer('getPlan', refused('NOT_VISIBLE'))
    const doc = await renderScreen(<HandoverApp />)

    expect(titlesOf(doc(), 'SectionMessage')).toContain('Handover could not open this handover')
    expect(textOf(doc())).toContain('This is not a handover you prepare, or it no longer exists.')
    expect(withText(doc(), 'Button', 'Try again')).toBeUndefined()
  })

  test('a handover that cannot be opened says so, and Try again asks again', async () => {
    const { backend } = openPlan({ getPlan: ok(scannedPlan) })
    backend.answer('getPlan', refused('PRODUCT_UNAVAILABLE'))
    const doc = await renderScreen(<HandoverApp />)

    expect(titlesOf(doc(), 'SectionMessage')).toContain('Handover could not open this handover')
    await press(withText(doc(), 'Button', 'Try again'))

    expect(tabs(doc())).toEqual(['Jira 9', 'Confluence 2', 'Service Management 1', 'Checklist'])
  })

  test('All handovers goes back to the list', async () => {
    const { history } = openPlan({
      getPlan: ok(scannedPlan),
      getViewer: ok({ role: 'admin' }),
      listHandovers: ok({ handovers: [], people: {} }),
    })
    const doc = await renderScreen(<HandoverApp />)

    await press(withText(doc(), 'Button', 'All handovers'))

    expect(history.location.pathname).toBe('/')
    expect(textOf(doc())).toContain('Who is leaving?')
  })
})
