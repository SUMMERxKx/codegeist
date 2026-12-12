import React from 'react'
import { describe, expect, test } from 'vitest'
import type { PageLink, Plan } from '../../../src/features/handover/get-plan'
import { HandoverApp } from '../../../src/screens/handover/handover-app'
import type { Step } from '../../../src/shared/step'
import { fakeBackend, never } from '../backend'
import { ofType, press, renderScreen, textOf, titlesOf, withText, type ForgeDoc } from '../ui-kit'
import { openAt } from '../ui-kit-bridge'
import { handover, itemsFor, ok, refused, scannedPlan, states } from './answers'

const pageUrl = 'https://example.atlassian.net/wiki/spaces/IT/pages/300001'
const written: PageLink = { written: true, url: pageUrl, spaceChosen: true }
const noSpace: PageLink = { written: false, url: null, spaceChosen: false }

const planIn = (status: Plan['handover']['status'], changes: Partial<Plan> = {}): Plan => ({
  ...scannedPlan,
  handover: { ...handover, status },
  ...changes,
})

const step = (value: Step) => ok(value)

const openPlan = (defaults: Record<string, unknown>) => {
  openAt(`/handover/${handover.id}`)
  return fakeBackend({ listItems: itemsFor, getPlan: ok(scannedPlan), ...defaults })
}

const pageButton = (doc: ForgeDoc, words: string) => withText(doc, 'LoadingButton', words)

const linksIn = (doc: ForgeDoc) =>
  ofType(doc, 'Link').map(({ props }) => ({ href: props['href'], openNewTab: props['openNewTab'] }))

const waitingPlan = (page: PageLink) =>
  planIn('waiting', {
    review: { ...scannedPlan.review, states: states({ ready: 10, by_hand: 1 }) },
    preview: { by: '712020:admin', finished: true, appeared: 0, notSearched: [] },
    page,
  })

describe('the handover page on the plan', () => {
  test('a plan without a page offers to write one, then links to it once written', async () => {
    const backend = openPlan({
      writeHandoverPage: step({ state: 'done', done: 2, total: 2 }),
    })
    backend.answer('getPlan', ok(scannedPlan), ok(planIn('preparing', { page: written })))
    const doc = await renderScreen(<HandoverApp />)

    expect(textOf(doc())).toContain('The handover page in Confluence is the lasting record')
    expect(linksIn(doc()).filter(({ href }) => href === pageUrl)).toEqual([])
    await press(pageButton(doc(), 'Write handover page'))

    expect(backend.calls('writeHandoverPage')).toEqual([
      ['writeHandoverPage', { handoverId: handover.id }],
    ])
    expect(pageButton(doc(), 'Update handover page')).toBeDefined()
    expect(linksIn(doc())).toContainEqual({ href: pageUrl, openNewTab: true })
    expect(textOf(doc())).toContain('Open the handover page')
  })

  test('a long write shows its progress and stays busy until it is done', async () => {
    const backend = openPlan({ writeHandoverPage: never })
    backend.answer('writeHandoverPage', step({ state: 'running', done: 1, total: 2 }))
    const doc = await renderScreen(<HandoverApp />)

    await press(pageButton(doc(), 'Write handover page'))

    expect(textOf(doc())).toContain('Writing the handover page: 1 of 2 steps')
    expect(pageButton(doc(), 'Write handover page')?.props['isLoading']).toBe(true)
  })

  test('with no space chosen and no page yet, it says where to choose one and offers no button', async () => {
    openPlan({ getPlan: ok(planIn('preparing', { page: noSpace })) })
    const doc = await renderScreen(<HandoverApp />)

    expect(titlesOf(doc(), 'SectionMessage')).toContain('Choose where handover pages go')
    expect(textOf(doc())).toContain('A Jira admin chooses one in Get started')
    expect(pageButton(doc(), 'Write handover page')).toBeUndefined()
  })

  test('a written page can be updated even when no space is chosen any more', async () => {
    openPlan({
      getPlan: ok(planIn('done', { page: { ...written, spaceChosen: false } })),
    })
    const doc = await renderScreen(<HandoverApp />)

    expect(pageButton(doc(), 'Update handover page')).toBeDefined()
    expect(linksIn(doc())).toContainEqual({ href: pageUrl, openNewTab: true })
  })

  test('a page written without a link still offers Update, with nothing to open', async () => {
    openPlan({ getPlan: ok(planIn('preparing', { page: { ...written, url: null } })) })
    const doc = await renderScreen(<HandoverApp />)

    expect(pageButton(doc(), 'Update handover page')).toBeDefined()
    expect(textOf(doc())).not.toContain('Open the handover page')
  })

  test('a plan still scanning has no page section', async () => {
    openPlan({
      getPlan: ok(planIn('scanning', { scan: { ...scannedPlan.scan, finished: false } })),
      scanHandover: never,
    })
    const doc = await renderScreen(<HandoverApp />)

    expect(textOf(doc())).not.toContain('lasting record')
  })

  test('a cancelled plan has no page section', async () => {
    openPlan({ getPlan: ok(planIn('cancelled', { page: written })) })
    const doc = await renderScreen(<HandoverApp />)

    expect(textOf(doc())).not.toContain('lasting record')
    expect(pageButton(doc(), 'Update handover page')).toBeUndefined()
  })

  test('Confluence turning the page down says it may be archived, and Try again writes again', async () => {
    const backend = openPlan({ getPlan: ok(planIn('preparing', { page: written })) })
    backend.answer(
      'writeHandoverPage',
      refused('REFUSED'),
      step({ state: 'done', done: 2, total: 2 }),
    )
    const doc = await renderScreen(<HandoverApp />)

    await press(pageButton(doc(), 'Update handover page'))

    expect(titlesOf(doc(), 'SectionMessage')).toContain('The handover page was not written')
    expect(textOf(doc())).toContain('It may be archived, or its space may need approval')
    await press(withText(doc(), 'Button', 'Try again'))
    expect(backend.calls('writeHandoverPage')).toHaveLength(2)
  })

  test('other failures use the usual words, such as a space that was never chosen', async () => {
    const backend = openPlan({})
    backend.answer('writeHandoverPage', step({ state: 'failed', code: 'NO_PAGE_SPACE' }))
    const doc = await renderScreen(<HandoverApp />)

    await press(pageButton(doc(), 'Write handover page'))

    expect(textOf(doc())).toContain('No space is chosen for handover pages.')
  })

  test('someone else writing the page at the same moment is said plainly', async () => {
    const backend = openPlan({ writeHandoverPage: never })
    backend.answer('writeHandoverPage', step({ state: 'busy' }))
    const doc = await renderScreen(<HandoverApp />)

    await press(pageButton(doc(), 'Write handover page'))

    expect(textOf(doc())).toContain('Someone else is writing this handover page right now.')
  })
})

describe('the page and applying', () => {
  test('approving writes the page first, and applying waits for it', async () => {
    const backend = openPlan({
      getPlan: ok(waitingPlan(written)),
      checkPlan: step({ state: 'done', done: 10, total: 10 }),
      approvePlan: ok({ approved: true }),
      writeHandoverPage: never,
      applyHandover: never,
    })
    const doc = await renderScreen(<HandoverApp />)
    backend.answer('getPlan', ok(planIn('applying', { page: written })))

    await press(withText(doc(), 'LoadingButton', 'Approve and start applying'))

    expect(backend.calls('writeHandoverPage')).toHaveLength(1)
    expect(backend.calls('applyHandover')).toEqual([])
    expect(textOf(doc())).toContain('Writing the handover page first')
    expect(withText(doc(), 'Button', 'Continue')).toBeUndefined()
  })

  test('a page that cannot be written does not hold up applying', async () => {
    const backend = openPlan({
      getPlan: ok(waitingPlan(written)),
      checkPlan: step({ state: 'done', done: 10, total: 10 }),
      approvePlan: ok({ approved: true }),
      writeHandoverPage: refused('REFUSED'),
      applyHandover: never,
    })
    const doc = await renderScreen(<HandoverApp />)
    backend.answer(
      'getPlan',
      ok(planIn('applying', { page: written })),
      ok(planIn('applying', { page: written })),
    )

    await press(withText(doc(), 'LoadingButton', 'Approve and start applying'))

    expect(backend.calls('applyHandover')).toHaveLength(1)
    expect(titlesOf(doc(), 'SectionMessage')).toContain('The handover page was not written')
  })

  test('with nowhere to write the page, approving starts applying at once', async () => {
    const backend = openPlan({
      getPlan: ok(waitingPlan(noSpace)),
      checkPlan: step({ state: 'done', done: 10, total: 10 }),
      approvePlan: ok({ approved: true }),
      applyHandover: never,
    })
    const doc = await renderScreen(<HandoverApp />)
    backend.answer('getPlan', ok(planIn('applying', { page: noSpace })))

    await press(withText(doc(), 'LoadingButton', 'Approve and start applying'))

    expect(backend.calls('writeHandoverPage')).toEqual([])
    expect(backend.calls('applyHandover')).toHaveLength(1)
  })

  test('with nowhere to write the page, the end of applying writes nothing', async () => {
    const backend = openPlan({
      getPlan: ok(planIn('applying', { page: noSpace })),
    })
    backend.answer('applyHandover', step({ state: 'done', done: 10, total: 10 }))
    backend.answer(
      'getPlan',
      ok(planIn('applying', { page: noSpace })),
      ok(planIn('done', { page: noSpace })),
    )
    const doc = await renderScreen(<HandoverApp />)

    await press(withText(doc(), 'Button', 'Continue'))

    expect(backend.calls('writeHandoverPage')).toEqual([])
  })
})
