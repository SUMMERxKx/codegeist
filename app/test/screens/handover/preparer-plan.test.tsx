import React from 'react'
import { describe, expect, test } from 'vitest'
import type { Plan } from '../../../src/features/handover/get-plan'
import { HandoverApp } from '../../../src/screens/handover/handover-app'
import { fakeBackend } from '../backend'
import { ofType, renderScreen, textOf, titlesOf, withText, type ForgeDoc } from '../ui-kit'
import { openAt } from '../ui-kit-bridge'
import { admin, handover, itemsFor, ok, scannedPlan, states } from './answers'

const asPreparer = (status: Plan['handover']['status'], changes: Partial<Plan> = {}): Plan => ({
  ...scannedPlan,
  role: 'preparer',
  handover: { ...handover, status, preparedBy: '712020:sam' },
  ...changes,
})

const openPlan = (plan: Plan) => {
  openAt(`/handover/${handover.id}`)
  return fakeBackend({ listItems: itemsFor, getPlan: ok(plan) })
}

const buttons = (doc: ForgeDoc) =>
  [...ofType(doc, 'Button'), ...ofType(doc, 'LoadingButton')].map((button) => textOf(button))

const editors = (doc: ForgeDoc) =>
  [...ofType(doc, 'UserPicker'), ...ofType(doc, 'Select'), ...ofType(doc, 'Checkbox')].filter(
    (field) => field.props['isDisabled'] !== true,
  )

describe('a plan the preparer is preparing', () => {
  test('can be reviewed, edited and submitted, but not cancelled', async () => {
    openPlan(asPreparer('preparing'))

    const doc = await renderScreen(<HandoverApp />)

    expect(buttons(doc())).toEqual(
      expect.arrayContaining(['Scan again', 'Submit for approval']) as unknown,
    )
    expect(buttons(doc())).not.toContain('Cancel handover')
    expect(buttons(doc())).not.toContain('Change preparer')
    expect(editors(doc()).length).toBeGreaterThan(0)
  })

  test('says how many items only an admin may see, without naming them', async () => {
    openPlan(asPreparer('preparing', { hidden: 2 }))

    const doc = await renderScreen(<HandoverApp />)

    expect(textOf(doc())).toContain(
      '2 items more were found by a Jira admin, and only an admin may see them.',
    )
  })

  test('a plan sent back shows who sent it, their note, and Submit for approval again', async () => {
    openPlan(
      asPreparer('sent_back', { sentBack: { by: admin, note: 'Who takes the dashboards?' } }),
    )

    const doc = await renderScreen(<HandoverApp />)

    expect(titlesOf(doc(), 'SectionMessage')).toContain('Sent back for changes')
    expect(textOf(doc())).toContain('Ines Garcia sent this plan back.')
    expect(textOf(doc())).toContain('“Who takes the dashboards?”')
    expect(ofType(doc(), 'Lozenge').map((lozenge) => textOf(lozenge))[0]).toBe('Sent back')
    expect(withText(doc(), 'LoadingButton', 'Submit for approval')).toBeDefined()
  })

  test('a plan sent back without a note shows only who sent it', async () => {
    openPlan(asPreparer('sent_back', { sentBack: { by: admin, note: null } }))

    const doc = await renderScreen(<HandoverApp />)

    const [banner] = ofType(doc(), 'SectionMessage').filter(
      (message) => message.props['title'] === 'Sent back for changes',
    )
    expect(textOf(banner as ForgeDoc)).toBe(
      'Ines Garcia sent this plan back. Make the changes, then submit it again.',
    )
  })
})

describe('a plan the preparer has submitted', () => {
  test('waits for a Jira admin, locked, with no check, approval or sending back', async () => {
    const backend = openPlan(asPreparer('waiting'))

    const doc = await renderScreen(<HandoverApp />)

    expect(titlesOf(doc(), 'SectionMessage')).toContain('Waiting for approval')
    expect(buttons(doc())).not.toEqual(
      expect.arrayContaining(['Approve and start applying']) as unknown,
    )
    for (const words of ['Send back', 'Check again', 'Scan again', 'Cancel handover']) {
      expect(buttons(doc())).not.toContain(words)
    }
    expect(editors(doc())).toEqual([])
    expect(backend.calls('checkPlan')).toEqual([])
  })

  test('while applying shows how far the admin has got, and cannot start or continue it', async () => {
    const backend = openPlan(asPreparer('applying', { apply: { done: 4, total: 10 } }))

    const doc = await renderScreen(<HandoverApp />)

    expect(textOf(doc())).toContain('A Jira admin is moving the items: 4 of 10 done.')
    expect(buttons(doc())).not.toContain('Continue')
    expect(backend.calls('applyHandover')).toEqual([])
  })

  test('once done shows the outcome, with no Retry', async () => {
    openPlan(
      asPreparer('done', {
        review: { ...scannedPlan.review, states: states({ moved: 8, failed: 2 }) },
        apply: { done: 10, total: 10 },
      }),
    )

    const doc = await renderScreen(<HandoverApp />)

    expect(titlesOf(doc(), 'SectionMessage')).toContain('Applied')
    expect(buttons(doc())).not.toContain('Retry items not moved')
  })

  test('the handover page is a link once written, and never a button', async () => {
    openPlan(
      asPreparer('waiting', { page: { written: true, url: '/wiki/x/1', spaceChosen: true } }),
    )
    const doc = await renderScreen(<HandoverApp />)

    expect(ofType(doc(), 'Link').map((link) => link.props['href'])).toContain('/wiki/x/1')
    expect(buttons(doc())).not.toEqual(
      expect.arrayContaining([expect.stringMatching(/handover page/)]) as unknown,
    )
  })

  test('before the page is written it says the admin writes it', async () => {
    const backend = openPlan(asPreparer('waiting'))
    const doc = await renderScreen(<HandoverApp />)

    expect(textOf(doc())).toContain('A Jira admin writes the handover page when they approve')
    expect(backend.calls('writeHandoverPage')).toEqual([])
  })
})
