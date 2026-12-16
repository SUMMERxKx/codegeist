import React, { act } from 'react'
import { describe, expect, test } from 'vitest'
import type { Plan } from '../../../src/features/handover/get-plan'
import { longestSendBackNote } from '../../../src/features/review/send-back'
import { HandoverApp } from '../../../src/screens/handover/handover-app'
import { searchDelayMs } from '../../../src/screens/ui/use-people-search'
import { cannotMove } from '../../../src/shared/cannot-move'
import type { Step } from '../../../src/shared/step'
import { fakeBackend, never } from '../backend'
import {
  choose,
  fire,
  ofType,
  press,
  renderScreen,
  textOf,
  titlesOf,
  withText,
  type ForgeDoc,
} from '../ui-kit'
import { openAt } from '../ui-kit-bridge'
import {
  ana,
  bo,
  confluenceItems,
  handover,
  itemsFor,
  jiraItems,
  ok,
  people,
  refused,
  sam,
  scannedPlan,
  states,
} from './answers'

const openPlan = (defaults: Record<string, unknown>) => {
  openAt(`/handover/${handover.id}`)
  return fakeBackend({ listItems: itemsFor, getPlan: ok(scannedPlan), ...defaults })
}

const planIn = (status: Plan['handover']['status'], changes: Partial<Plan> = {}): Plan => ({
  ...scannedPlan,
  handover: { ...handover, status },
  ...changes,
})

const step = (value: Step) => ok(value)

const rowOf = (doc: ForgeDoc, title: string) => {
  const row = ofType(doc, 'Row').find((candidate) => textOf(candidate).includes(title))
  if (!row) throw new Error(`No row for ${title}`)
  return row
}

const cellsOf = (row: ForgeDoc) => ofType(row, 'Cell')

const successorCell = (doc: ForgeDoc, title: string) => cellsOf(rowOf(doc, title))[4] as ForgeDoc
const noteCell = (doc: ForgeDoc, title: string) => cellsOf(rowOf(doc, title))[5] as ForgeDoc
const statusCell = (doc: ForgeDoc, title: string) => cellsOf(rowOf(doc, title))[6] as ForgeDoc

const pickerIn = (cell: ForgeDoc) => ofType(cell, 'Select')[0]

const searchIn = async (select: ForgeDoc | undefined, text: string) => {
  const onInputChange = select?.props['onInputChange']
  if (typeof onInputChange !== 'function') throw new Error('Not a searchable select')
  await act(async () => {
    ;(onInputChange as (value: string) => void)(text)
    await new Promise((resolve) => setTimeout(resolve, searchDelayMs + 20))
  })
  await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)))
}

const found = [
  { accountId: sam, displayName: 'Sam Okafor', email: 'sam@example.com', active: true },
  { accountId: '712020:sam-2', displayName: 'Sam Okafor', email: null, active: true },
  { accountId: '712020:gone', displayName: 'Sam Gone', email: null, active: false },
]

const pay1 = 'PAY-1 Rotate'
const runbook = 'Sample: payments API runbook'

describe('reviewing the plan', () => {
  test('the sample control makes one backend call, reports its counts and reloads the plan and rows', async () => {
    const backend = openPlan({
      getPlan: ok({ ...scannedPlan, hasSampleRows: true }),
      includeSampleOnly: ok({ included: 12, excluded: 30, changed: 30 }),
    })
    const doc = await renderScreen(<HandoverApp />)
    await press(withText(doc(), 'LoadingButton', 'Include sample rows only'))
    expect(backend.calls('includeSampleOnly')).toEqual([
      ['includeSampleOnly', { handoverId: handover.id }],
    ])
    expect(textOf(doc())).toContain(
      '12 sample rows included, 30 other rows excluded. 30 rows changed.',
    )
    expect(backend.calls('getPlan')).toHaveLength(2)
    expect(backend.calls('listItems').length).toBeGreaterThan(3)
  })

  test('the sample control shows a failed call and no success counts', async () => {
    openPlan({
      getPlan: ok({ ...scannedPlan, hasSampleRows: true }),
      includeSampleOnly: refused('LOCKED'),
    })
    const doc = await renderScreen(<HandoverApp />)
    await press(withText(doc(), 'LoadingButton', 'Include sample rows only'))
    expect(titlesOf(doc(), 'SectionMessage')).toContain('The sample selection was not completed')
    expect(textOf(doc())).not.toContain('rows changed.')
  })

  test.each(['preparing', 'waiting', 'applying', 'done', 'cancelled'] as const)(
    'the sample control is absent from %s without an editable sample selection',
    async (status) => {
      openPlan({ getPlan: ok(planIn(status, { hasSampleRows: status !== 'preparing' })) })
      const doc = await renderScreen(<HandoverApp />)
      expect(textOf(doc())).not.toContain('Include sample rows only')
    },
  )

  test('each row shows its successor by name and email, a note and an Include box', async () => {
    openPlan({})

    const doc = await renderScreen(<HandoverApp />)

    expect(pickerIn(successorCell(doc(), pay1))?.props['value']).toEqual({
      label: 'Sam Okafor · sam@example.com',
      value: sam,
    })
    expect(pickerIn(successorCell(doc(), runbook))?.props['value']).toEqual({
      label: `Ana Silva · ${ana}`,
      value: ana,
    })
    expect(ofType(noteCell(doc(), pay1), 'Textfield')).toHaveLength(1)
    expect(ofType(statusCell(doc(), pay1), 'Checkbox')[0]?.props['isChecked']).toBe(true)
    expect(textOf(statusCell(doc(), 'Sample Payments API'))).toContain('Choose a person.')
  })

  test('the successor picker offers only active people, each with an email or account id', async () => {
    openPlan({ findPeople: ok(found) })
    const doc = await renderScreen(<HandoverApp />)

    await searchIn(pickerIn(successorCell(doc(), pay1)), 'sam')

    expect(pickerIn(successorCell(doc(), pay1))?.props['options']).toEqual([
      { label: 'Sam Okafor · sam@example.com', value: sam },
      { label: 'Sam Okafor · 712020:sam-2', value: '712020:sam-2' },
    ])
  })

  test('choosing a successor saves it and shows them, keeping the plan counts fresh', async () => {
    const backend = openPlan({
      editItem: ok({ saved: true, state: 'ready', people: { [ana]: people[ana] } }),
    })
    const doc = await renderScreen(<HandoverApp />)
    const plansBefore = backend.calls('getPlan').length

    await choose(pickerIn(successorCell(doc(), 'Sample Payments API')), {
      label: 'Ana Silva',
      value: ana,
    })

    expect(backend.calls('editItem')).toEqual([
      ['editItem', { handoverId: handover.id, itemId: '11', field: 'successor', value: ana }],
    ])
    expect(pickerIn(successorCell(doc(), 'Sample Payments API'))?.props['value']).toEqual({
      label: `Ana Silva · ${ana}`,
      value: ana,
    })
    expect(textOf(statusCell(doc(), 'Sample Payments API'))).toContain('Ready')
    expect(backend.calls('getPlan').length).toBe(plansBefore + 1)
  })

  test('a successor who fails a check is refused with the reason, and the row keeps its choice', async () => {
    openPlan({ editItem: ok({ saved: false, refusal: 'not_assignable' }) })
    const doc = await renderScreen(<HandoverApp />)

    await choose(pickerIn(successorCell(doc(), pay1)), { label: 'Ana', value: ana })

    expect(textOf(successorCell(doc(), pay1))).toContain(
      'That person cannot be assigned work in this project.',
    )
    expect(pickerIn(successorCell(doc(), pay1))?.props['value']).toMatchObject({ value: sam })
  })

  test('who gets what shows how many people there are, and the rest a page at a time', async () => {
    const backend = openPlan({
      getPlan: ok({ ...scannedPlan, review: { ...scannedPlan.review, successorTotal: 3 } }),
      listSuccessors: ok({
        successors: [{ accountId: bo, count: 1 }],
        people: { [bo]: { name: 'Bo Chen', email: 'bo@example.com' } },
      }),
    })
    const doc = await renderScreen(<HandoverApp />)
    expect(textOf(doc())).toContain('Showing 2 of 3 people who take items.')
    expect(textOf(doc())).not.toContain('Bo Chen · bo@example.com: 1 item')

    await press(withText(doc(), 'Button', 'Show more people'))

    expect(backend.calls('listSuccessors')).toEqual([
      ['listSuccessors', { handoverId: handover.id, afterCount: '4', afterAccountId: ana }],
    ])
    expect(textOf(doc())).toContain('Ana Silva: 4 items. Bo Chen · bo@example.com: 1 item')
    expect(textOf(doc())).not.toContain('people who take items')
  })

  test('when the rest cannot be listed, the screen says why and keeps who it showed', async () => {
    openPlan({
      getPlan: ok({ ...scannedPlan, review: { ...scannedPlan.review, successorTotal: 3 } }),
      listSuccessors: refused('RATE_LIMITED'),
    })
    const doc = await renderScreen(<HandoverApp />)

    await press(withText(doc(), 'Button', 'Show more people'))

    expect(textOf(doc())).toContain('Showing 2 of 3 people who take items.')
    expect(ofType(doc(), 'SectionMessage').map((message) => message.props['title'])).toContain(
      'Handover could not list more people',
    )
  })

  test('a save that fails says why', async () => {
    openPlan({ editItem: refused('NOT_ALLOWED') })
    const doc = await renderScreen(<HandoverApp />)

    await fire(ofType(statusCell(doc(), pay1), 'Checkbox')[0], 'onChange', {
      target: { checked: false },
    })

    expect(ofType(statusCell(doc(), pay1), 'ErrorMessage')).toHaveLength(1)
  })

  test('unticking Include excludes the row', async () => {
    const backend = openPlan({
      editItem: ok({ saved: true, state: 'excluded', people: {} }),
    })
    const doc = await renderScreen(<HandoverApp />)

    await fire(ofType(statusCell(doc(), pay1), 'Checkbox')[0], 'onChange', {
      target: { checked: false },
    })

    expect(backend.calls('editItem')).toEqual([
      ['editItem', { handoverId: handover.id, itemId: '12', field: 'included', value: 'false' }],
    ])
    expect(textOf(statusCell(doc(), pay1))).toContain('Excluded')
    expect(ofType(statusCell(doc(), pay1), 'Checkbox')[0]?.props['isChecked']).toBe(false)
  })

  test('a note is saved when the field loses focus, only if it changed', async () => {
    const backend = openPlan({ editItem: ok({ saved: true, state: 'ready', people: {} }) })
    const doc = await renderScreen(<HandoverApp />)
    const field = () => ofType(noteCell(doc(), pay1), 'Textfield')[0]

    await fire(field(), 'onBlur', { target: { value: '   ' } })
    await fire(field(), 'onBlur', { target: { value: ' Keys live in the vault ' } })

    expect(backend.calls('editItem')).toEqual([
      [
        'editItem',
        { handoverId: handover.id, itemId: '12', field: 'note', value: 'Keys live in the vault' },
      ],
    ])
  })

  test('a default successor fills the rows without a choice, or every row', async () => {
    const backend = openPlan({
      findPeople: ok(found),
      setDefaultSuccessor: ok({ saved: true, chosen: 3 }),
    })
    const doc = await renderScreen(<HandoverApp />)
    const picker = () => ofType(doc(), 'Select')[0]
    const use = () => withText(doc(), 'LoadingButton', 'Use for these rows')
    expect(use()?.props['isDisabled']).toBe(true)

    await searchIn(picker(), 'sam')
    await choose(picker(), { label: 'Sam', value: sam })
    await fire(
      ofType(doc(), 'Checkbox').find((box) => box.props['name'] === 'only-unchosen'),
      'onChange',
      { target: { checked: false } },
    )
    await press(use())

    expect(backend.calls('setDefaultSuccessor')).toEqual([
      ['setDefaultSuccessor', { handoverId: handover.id, accountId: sam, onlyUnchosen: 'false' }],
    ])
    expect(textOf(doc())).toContain('The default successor now has 3 items.')
    expect(picker()?.props['value']).toEqual({ label: 'Sam Okafor · sam@example.com', value: sam })
  })

  test('a default successor picked from the search shows their name before it is used', async () => {
    openPlan({ findPeople: ok(found) })
    const doc = await renderScreen(<HandoverApp />)
    const picker = () => ofType(doc(), 'Select')[0]

    await searchIn(picker(), 'sam')
    await choose(picker(), { label: 'Sam Okafor · 712020:sam-2', value: '712020:sam-2' })

    expect(picker()?.props['value']).toEqual({
      label: 'Sam Okafor · 712020:sam-2',
      value: '712020:sam-2',
    })
  })

  test('a default successor who fails a check, or a failed save, is explained', async () => {
    const backend = openPlan({
      getPlan: ok(planIn('preparing', { handover: { ...handover, defaultSuccessor: sam } })),
    })
    backend.answer(
      'setDefaultSuccessor',
      ok({ saved: false, refusal: 'leaving' }),
      refused('UNKNOWN'),
    )
    const doc = await renderScreen(<HandoverApp />)
    const use = () => withText(doc(), 'LoadingButton', 'Use for these rows')

    await press(use())
    expect(textOf(doc())).toContain('That person has a handover of their own.')
    await press(use())
    expect(ofType(doc(), 'ErrorMessage').length).toBeGreaterThan(0)
    expect(backend.calls('setDefaultSuccessor')[0]?.[1]).toMatchObject({ onlyUnchosen: 'true' })
  })

  test('the plan says how many rows are ready, need a fix, and who gets what', async () => {
    openPlan({})

    const doc = await renderScreen(<HandoverApp />)

    expect(textOf(doc())).toContain('10 ready, 1 needs a fix, 0 excluded, 1 on the checklist.')
    expect(textOf(doc())).toContain(
      'Who gets what: Sam Okafor · sam@example.com: 6 items. Ana Silva: 4 items',
    )
  })

  test('Submit for approval locks the plan, and a refusal or busy plan says so', async () => {
    const backend = openPlan({})
    backend.answer(
      'submitPlan',
      refused('INVALID_INPUT'),
      ok({ submitted: false }),
      ok({ submitted: true }),
    )
    backend.answer('getPlan', ok(scannedPlan), ok(planIn('waiting')))
    const doc = await renderScreen(<HandoverApp />)
    const submit = () => withText(doc(), 'LoadingButton', 'Submit for approval')

    await press(submit())
    expect(titlesOf(doc(), 'SectionMessage')).toContain('The plan was not submitted')
    await press(submit())
    expect(titlesOf(doc(), 'SectionMessage')).toContain('Still working on this plan')
    backend.answer('checkPlan', never)
    await press(submit())

    expect(backend.calls('submitPlan')).toHaveLength(3)
    expect(submit()).toBeUndefined()
    expect(backend.calls('checkPlan')).toEqual([['checkPlan', { handoverId: handover.id }]])
  })

  test('the Checklist tab lists what Handover cannot find or move, with why and where', async () => {
    openPlan({})

    const doc = await renderScreen(<HandoverApp />)

    const table = ofType(doc(), 'DynamicTable').find(
      (node) => node.props['label'] === 'What Handover cannot move',
    ) as ForgeDoc
    const rows = ofType(table, 'Row').map((row) => cellsOf(row).map((cell) => textOf(cell)))
    expect(rows).toEqual(cannotMove.map(({ what, why, where }) => [what, why, where]))
    expect(rows.map(([what]) => what)).toContain('Private dashboards the leaver owns')
  })
})

const waitingPlan = (changes: Partial<Plan> = {}) =>
  planIn('waiting', {
    review: { ...scannedPlan.review, states: states({ ready: 10, by_hand: 1 }) },
    preview: { by: '712020:admin', finished: true, appeared: 0, notSearched: [] },
    ...changes,
  })

describe('approving the plan', () => {
  test('opening a waiting plan checks every item again as you before offering approval', async () => {
    const backend = openPlan({ getPlan: ok(waitingPlan()), checkPlan: never })

    const doc = await renderScreen(<HandoverApp />)

    expect(backend.calls('checkPlan')).toHaveLength(1)
    expect(withText(doc(), 'LoadingButton', 'Approve and start applying')).toBeUndefined()
    expect(lozengesOf(doc())[0]).toBe('Waiting')
  })

  test('after the sweep, nothing changed says so and Approve writes the page, then starts applying', async () => {
    const backend = openPlan({
      getPlan: ok(waitingPlan()),
      checkPlan: step({ state: 'done', done: 10, total: 10 }),
      approvePlan: ok({ approved: true }),
      writeHandoverPage: step({ state: 'done', done: 2, total: 2 }),
      applyHandover: never,
    })
    const doc = await renderScreen(<HandoverApp />)

    expect(textOf(doc())).toContain('Nothing changed since the scan.')
    expect(textOf(doc())).toContain('Each page that moves gets a new version in its history')
    expect(textOf(doc()).split('Prepared by ')).toHaveLength(2)
    backend.answer('getPlan', ok(planIn('applying')), ok(planIn('applying')))
    await press(withText(doc(), 'LoadingButton', 'Approve and start applying'))

    expect(backend.calls('approvePlan')).toEqual([
      ['approvePlan', { handoverId: handover.id, mark: '3' }],
    ])
    expect(backend.calls('applyHandover')).toEqual([['applyHandover', { handoverId: handover.id }]])
    const order = backend.call.mock.calls.map(([key]) => key)
    expect(order.indexOf('writeHandoverPage')).toBeLessThan(order.indexOf('applyHandover'))
    expect(titlesOf(doc(), 'SectionMessage')).toContain('Keep this tab open and in front')
  })

  test('changes made through AI are counted and listed for the approver, each with its reason', async () => {
    const throughAi = {
      count: 4,
      latest: [
        {
          action: 'submit' as const,
          title: null,
          hidden: false,
          to: null,
          by: sam,
          reason: 'Everything has a successor now',
        },
        {
          action: 'choose' as const,
          title: 'PAY-1 Rotate keys',
          hidden: false,
          to: ana,
          by: sam,
          reason: 'Ana runs payments now',
        },
        {
          action: 'note' as const,
          title: null,
          hidden: true,
          to: null,
          by: sam,
          reason: null,
        },
      ],
    }
    openPlan({
      getPlan: ok(
        waitingPlan({
          review: { ...scannedPlan.review, states: states({ ready: 10 }), throughAi },
        }),
      ),
      checkPlan: step({ state: 'done', done: 10, total: 10 }),
    })

    const doc = await renderScreen(<HandoverApp />)

    expect(titlesOf(doc(), 'SectionMessage')).toContain('4 changes made through AI')
    // Each change and its reason are one line, so a reason never reads as the next change's.
    const message = ofType(doc(), 'SectionMessage').find(
      (node) => node.props['title'] === '4 changes made through AI',
    )
    expect(message && ofType(message, 'Text').map(textOf)).toEqual([
      'Sam Okafor submitted the plan. Reason given: “Everything has a successor now”',
      'Sam Okafor chose a successor for “PAY-1 Rotate keys”: Ana Silva. Reason given: “Ana runs payments now”',
      'Sam Okafor wrote a note on an item Jira or Confluence does not show you. Its reason is not shown either.',
      'Showing the latest 3 of 4.',
    ])
    expect(message && textOf(message)).not.toContain(ana)
  })

  test('a plan with no change made through AI shows no such list', async () => {
    openPlan({
      getPlan: ok(waitingPlan()),
      checkPlan: step({ state: 'done', done: 10, total: 10 }),
    })

    const doc = await renderScreen(<HandoverApp />)

    expect(textOf(doc())).not.toContain('through AI')
  })

  test('the sweep names what changed, appeared, or this admin cannot apply', async () => {
    openPlan({
      getPlan: ok(
        waitingPlan({
          review: {
            ...scannedPlan.review,
            states: states({
              ready: 6,
              changed: 2,
              gone: 1,
              not_allowed: 1,
              choose: 1,
              refused: 1,
            }),
          },
          preview: {
            by: '712020:admin',
            finished: true,
            appeared: 1,
            notSearched: [{ collector: 'filters', reason: 'NOT_ALLOWED' }],
          },
        }),
      ),
      checkPlan: step({ state: 'done', done: 10, total: 10 }),
    })

    const doc = await renderScreen(<HandoverApp />)

    const changes = withText(doc(), 'SectionMessage', 'now belong') as ForgeDoc
    expect(textOf(changes)).toContain('2 now belong to someone else. They will be skipped.')
    expect(textOf(changes)).toContain('1 is archived or hidden from you. It goes to the checklist.')
    expect(textOf(changes)).toContain('1 is not yours to change. It goes to the checklist.')
    expect(textOf(changes)).toContain('1 is new since the scan.')
    expect(textOf(changes)).toContain('Not searched again')
    expect(titlesOf(doc(), 'SectionMessage')).toContain('Successors needed')
    expect(textOf(doc())).toContain('2 items need a successor from you before you can approve.')
    expect(
      withText(doc(), 'LoadingButton', 'Approve and start applying')?.props['isDisabled'],
    ).toBe(true)
  })

  test('while waiting, only rows needing a successor can be edited', async () => {
    openPlan({
      getPlan: ok(waitingPlan()),
      checkPlan: step({ state: 'done', done: 10, total: 10 }),
    })

    const doc = await renderScreen(<HandoverApp />)

    expect(pickerIn(successorCell(doc(), 'Sample Payments API'))).toBeDefined()
    expect(pickerIn(successorCell(doc(), pay1))).toBeUndefined()
    expect(textOf(successorCell(doc(), pay1))).toBe('Sam Okafor · sam@example.com')
    expect(ofType(noteCell(doc(), pay1), 'Textfield')).toEqual([])
    expect(ofType(statusCell(doc(), pay1), 'Checkbox')).toEqual([])
    expect(withText(doc(), 'Button', 'Scan again')).toBeUndefined()
  })

  test('Check again sweeps again; Send back reopens the plan', async () => {
    const backend = openPlan({
      getPlan: ok(waitingPlan()),
      checkPlan: step({ state: 'done', done: 10, total: 10 }),
      checkAgain: ok({ restarted: true }),
      sendBack: ok({ sentBack: true }),
    })
    const doc = await renderScreen(<HandoverApp />)

    await press(withText(doc(), 'Button', 'Check again'))
    expect(backend.calls('checkPlan')).toHaveLength(2)

    backend.answer('getPlan', ok(planIn('sent_back')))
    await press(withText(doc(), 'Button', 'Send back'))
    expect(textOf(withText(doc(), 'Modal', 'Send this plan back?') ?? doc())).toContain(
      'It goes back to Ines Garcia to change.',
    )
    expect(ofType(doc(), 'TextArea')[0]?.props['maxLength']).toBe(longestSendBackNote)
    await fire(ofType(doc(), 'TextArea')[0], 'onChange', {
      target: { value: 'Who takes the dashboards?' },
    })
    await press(withText(doc(), 'LoadingButton', 'Send back'))

    expect(backend.calls('sendBack')).toEqual([
      ['sendBack', { handoverId: handover.id, note: 'Who takes the dashboards?' }],
    ])
    expect(ofType(doc(), 'Modal')).toEqual([])
    expect(withText(doc(), 'LoadingButton', 'Submit for approval')).toBeDefined()
  })

  test('Send back can be called off, and a refusal or busy plan keeps the dialog open', async () => {
    const backend = openPlan({
      getPlan: ok(waitingPlan()),
      checkPlan: step({ state: 'done', done: 10, total: 10 }),
    })
    backend.answer('sendBack', refused('CONFLICT'), ok({ sentBack: false }))
    const doc = await renderScreen(<HandoverApp />)

    await press(withText(doc(), 'Button', 'Send back'))
    await press(withText(doc(), 'Button', 'Keep reviewing'))
    expect(ofType(doc(), 'Modal')).toEqual([])
    expect(backend.calls('sendBack')).toEqual([])

    await press(withText(doc(), 'Button', 'Send back'))
    await press(withText(doc(), 'LoadingButton', 'Send back'))
    expect(titlesOf(doc(), 'SectionMessage')).toContain('The plan was not sent back')
    await press(withText(doc(), 'LoadingButton', 'Send back'))
    expect(titlesOf(doc(), 'SectionMessage')).toContain('Not sent back yet')
    expect(backend.calls('sendBack')[0]).toEqual([
      'sendBack',
      { handoverId: handover.id, note: '' },
    ])
    expect(ofType(doc(), 'Modal')).toHaveLength(1)
  })

  test('a plan changed by someone else, or a busy step, is explained and nothing starts', async () => {
    const backend = openPlan({
      getPlan: ok(waitingPlan()),
      checkPlan: step({ state: 'done', done: 10, total: 10 }),
    })
    backend.answer('approvePlan', refused('CONFLICT'), ok({ approved: false }))
    const doc = await renderScreen(<HandoverApp />)
    const approve = () => withText(doc(), 'LoadingButton', 'Approve and start applying')

    const plansBefore = backend.calls('getPlan').length
    await press(approve())
    expect(textOf(doc())).toContain('The plan changed since you opened it.')
    expect(backend.calls('getPlan').length).toBe(plansBefore + 1)
    await press(approve())

    expect(titlesOf(doc(), 'SectionMessage')).toContain('Someone else is on it')
    expect(backend.calls('applyHandover')).toEqual([])
  })

  test('a sweep that stops says why and offers Try again', async () => {
    const backend = openPlan({ getPlan: ok(waitingPlan()) })
    backend.answer('checkPlan', step({ state: 'failed', code: 'NOT_ALLOWED' }), never)
    const doc = await renderScreen(<HandoverApp />)

    expect(titlesOf(doc(), 'SectionMessage')).toContain('The check stopped')
    await press(withText(doc(), 'Button', 'Try again'))

    expect(backend.calls('checkPlan')).toHaveLength(2)
    expect(textOf(doc())).toContain('Checking every item again as you')
  })
})

const lozengesOf = (doc: ForgeDoc) => ofType(doc, 'Lozenge').map((lozenge) => textOf(lozenge))

describe('applying the plan', () => {
  test('a reopened plan that is applying offers Continue, with how far it got', async () => {
    const backend = openPlan({
      getPlan: ok(planIn('applying', { apply: { done: 4, total: 10 } })),
      applyHandover: never,
    })
    const doc = await renderScreen(<HandoverApp />)

    expect(backend.calls('applyHandover')).toEqual([])
    expect(textOf(doc())).toContain('Applying stopped at 4 of 10.')
    await press(withText(doc(), 'Button', 'Continue'))

    expect(backend.calls('applyHandover')).toHaveLength(1)
    expect(textOf(doc())).toContain('Only your open screen can act as you.')
  })

  test('applying shows progress, then the outcome once every slice is done, and updates the page', async () => {
    const backend = openPlan({
      getPlan: ok(planIn('applying', { apply: { done: 0, total: 10 } })),
      writeHandoverPage: step({ state: 'done', done: 2, total: 2 }),
    })
    backend.answer(
      'applyHandover',
      step({ state: 'running', done: 3, total: 10 }),
      step({ state: 'done', done: 10, total: 10 }),
    )
    const donePlan = ok(
      planIn('done', {
        review: { ...scannedPlan.review, states: states({ moved: 8, changed: 1, by_hand: 1 }) },
        apply: { done: 10, total: 10 },
      }),
    )
    backend.answer(
      'getPlan',
      ok(planIn('applying', { apply: { done: 0, total: 10 } })),
      donePlan,
      donePlan,
    )
    const doc = await renderScreen(<HandoverApp />)

    await press(withText(doc(), 'Button', 'Continue'))

    expect(backend.calls('applyHandover')).toHaveLength(2)
    expect(textOf(doc())).toContain('8 moved, 1 skipped, 1 on the checklist, 0 not moved.')
    expect(withText(doc(), 'LoadingButton', 'Retry items not moved')).toBeUndefined()
    expect(lozengesOf(doc())[0]).toBe('Done')
    expect(backend.calls('writeHandoverPage')).toEqual([
      ['writeHandoverPage', { handoverId: handover.id }],
    ])
  })

  test('items not moved are counted with Retry, which applies them again', async () => {
    const backend = openPlan({
      getPlan: ok(
        planIn('done', {
          review: { ...scannedPlan.review, states: states({ moved: 8, failed: 2 }) },
        }),
      ),
      applyHandover: never,
    })
    backend.answer('retryFailed', refused('NOT_ALLOWED'), ok({ retried: 0 }), ok({ retried: 2 }))
    const doc = await renderScreen(<HandoverApp />)
    const retry = () => withText(doc(), 'LoadingButton', 'Retry items not moved')

    expect(textOf(doc())).toContain('2 items were not moved. Each row says why.')
    await press(retry())
    expect(textOf(doc())).toContain('You do not have permission for this.')
    await press(retry())
    expect(textOf(doc())).toContain('Someone else is applying this handover')
    backend.answer('getPlan', ok(planIn('applying')))
    await press(retry())

    expect(backend.calls('retryFailed')).toHaveLength(3)
    expect(backend.calls('applyHandover')).toHaveLength(1)
  })

  test('rows after applying say what happened to each, and are no longer editable', async () => {
    openPlan({
      getPlan: ok(planIn('done')),
      listItems: (payload: unknown) =>
        (payload as { product: string }).product === 'confluence'
          ? ok({
              ...confluenceItems,
              items: confluenceItems.items.map((item) => ({
                ...item,
                status: 'failed',
                reason: 'REFUSED',
                state: 'failed',
              })),
            })
          : itemsFor(payload),
    })

    const doc = await renderScreen(<HandoverApp />)

    expect(textOf(statusCell(doc(), runbook))).toContain('Fix needed')
    expect(textOf(statusCell(doc(), runbook))).toContain('Atlassian turned this down.')
    expect(pickerIn(successorCell(doc(), runbook))).toBeUndefined()
    expect(jiraItems.items).toHaveLength(2)
  })
})

describe('changing who prepares', () => {
  const dialog = (doc: ForgeDoc) => ofType(doc, 'Modal')[0]

  test('an admin picks a new preparer, is told what they will see, and the plan reloads', async () => {
    const backend = openPlan({
      findPeople: ok(found),
      changePreparer: ok({ changed: true }),
    })
    const doc = await renderScreen(<HandoverApp />)
    const plansBefore = backend.calls('getPlan').length

    await press(withText(doc(), 'Button', 'Change preparer'))
    expect(textOf(dialog(doc()) as ForgeDoc)).toContain(
      'The new preparer sees none of the current preparer’s finds.',
    )
    expect(withText(doc(), 'LoadingButton', 'Change preparer')?.props['isDisabled']).toBe(true)
    await searchIn(ofType(dialog(doc()) as ForgeDoc, 'Select')[0], 'Sam')
    expect(
      ofType(dialog(doc()) as ForgeDoc, 'Select')[0]?.props['options'] as { label: string }[],
    ).toHaveLength(2)
    await choose(ofType(dialog(doc()) as ForgeDoc, 'Select')[0], {
      label: 'Sam Okafor · sam@example.com',
      value: sam,
    })
    expect(textOf(dialog(doc()) as ForgeDoc)).not.toContain('Unnamed account')
    await press(withText(doc(), 'LoadingButton', 'Change preparer'))

    expect(backend.calls('changePreparer')).toEqual([
      ['changePreparer', { handoverId: handover.id, accountId: sam }],
    ])
    expect(dialog(doc())).toBeUndefined()
    expect(backend.calls('getPlan').length).toBeGreaterThan(plansBefore)
  })

  test('a busy plan or a refusal keeps the dialog open and says why; Keep the preparer closes it', async () => {
    const backend = openPlan({ findPeople: ok(found) })
    backend.answer('changePreparer', ok({ changed: false }), refused('OWN_HANDOVER'))
    const doc = await renderScreen(<HandoverApp />)

    await press(withText(doc(), 'Button', 'Change preparer'))
    await searchIn(ofType(dialog(doc()) as ForgeDoc, 'Select')[0], 'Sam')
    await choose(ofType(dialog(doc()) as ForgeDoc, 'Select')[0], { label: 'Sam', value: sam })
    await press(withText(doc(), 'LoadingButton', 'Change preparer'))
    expect(titlesOf(doc(), 'SectionMessage')).toContain('Not changed yet')
    await press(withText(doc(), 'LoadingButton', 'Change preparer'))
    expect(titlesOf(doc(), 'SectionMessage')).toContain('The preparer was not changed')
    await press(withText(doc(), 'Button', 'Keep the preparer'))

    expect(dialog(doc())).toBeUndefined()
  })

  test('is offered on a waiting plan, and not once applying', async () => {
    openPlan({ getPlan: ok(planIn('waiting')), checkPlan: never })
    const waiting = await renderScreen(<HandoverApp />)
    expect(withText(waiting(), 'Button', 'Change preparer')).toBeDefined()

    openPlan({ getPlan: ok(planIn('applying')), applyHandover: never })
    const applying = await renderScreen(<HandoverApp />)
    expect(ofType(applying(), 'Lozenge').map((lozenge) => textOf(lozenge))[0]).toBe('Applying')
    expect(withText(applying(), 'Button', 'Change preparer')).toBeUndefined()
  })
})

describe('ending a handover', () => {
  const cancelButton = (doc: ForgeDoc) => withText(doc, 'Button', 'Cancel handover')
  const confirmButton = (doc: ForgeDoc) => withText(doc, 'LoadingButton', 'Cancel handover')

  test('Cancel asks first, saying nothing moves, and Keep it changes nothing', async () => {
    const backend = openPlan({})
    const doc = await renderScreen(<HandoverApp />)

    expect(ofType(doc(), 'Modal')).toHaveLength(0)
    await press(cancelButton(doc()))

    const dialog = ofType(doc(), 'Modal')[0]
    if (!dialog) throw new Error('No dialog')
    expect(textOf(dialog)).toContain('Cancel this handover?')
    expect(textOf(dialog)).toContain('Nothing has moved yet, and nothing will.')
    expect(textOf(dialog)).toContain('Priya Shah can then be picked as a successor')
    await press(withText(doc(), 'Button', 'Keep it'))

    expect(ofType(doc(), 'Modal')).toHaveLength(0)
    expect(backend.calls('cancelHandover')).toEqual([])
  })

  test('cancelling reloads the plan as cancelled, read only and with nothing left to do', async () => {
    const backend = openPlan({})
    backend.answer('cancelHandover', ok({ cancelled: true }))
    const doc = await renderScreen(<HandoverApp />)
    backend.answer('getPlan', ok(planIn('cancelled')))

    await press(cancelButton(doc()))
    await press(confirmButton(doc()))

    expect(backend.calls('cancelHandover')).toEqual([
      ['cancelHandover', { handoverId: handover.id }],
    ])
    expect(ofType(doc(), 'Modal')).toHaveLength(0)
    expect(textOf(ofType(doc(), 'Lozenge')[0] as ForgeDoc)).toBe('Cancelled')
    expect(textOf(doc())).toContain('This handover was cancelled before anything moved.')
    expect(cancelButton(doc())).toBeUndefined()
    expect(withText(doc(), 'LoadingButton', 'Submit for approval')).toBeUndefined()
    expect(withText(doc(), 'Button', 'Scan again')).toBeUndefined()
    expect(pickerIn(successorCell(doc(), pay1))).toBeUndefined()
  })

  test('a busy step or a refusal keeps the dialog open and says why', async () => {
    const backend = openPlan({})
    backend.answer('cancelHandover', ok({ cancelled: false }), refused('CONFLICT'))
    const doc = await renderScreen(<HandoverApp />)

    await press(cancelButton(doc()))
    await press(confirmButton(doc()))
    expect(titlesOf(doc(), 'SectionMessage')).toContain('Not cancelled yet')
    expect(textOf(doc())).toContain('Try again in a minute.')
    await press(confirmButton(doc()))

    expect(titlesOf(doc(), 'SectionMessage')).toContain('The handover was not cancelled')
    expect(titlesOf(doc(), 'SectionMessage')).not.toContain('Not cancelled yet')
    expect(ofType(doc(), 'Modal')).toHaveLength(1)
    expect(textOf(ofType(doc(), 'Lozenge')[0] as ForgeDoc)).toBe('Preparing')
  })

  test('a plan waiting for approval can be cancelled; one applying or done cannot', async () => {
    const waiting = openPlan({ getPlan: ok(planIn('waiting')), checkPlan: never })
    let doc = await renderScreen(<HandoverApp />)
    expect(cancelButton(doc())).toBeDefined()
    expect(waiting.calls('checkPlan')).toHaveLength(1)

    openPlan({ getPlan: ok(planIn('applying')), applyHandover: never })
    doc = await renderScreen(<HandoverApp />)
    expect(cancelButton(doc())).toBeUndefined()

    openPlan({ getPlan: ok(planIn('done')) })
    doc = await renderScreen(<HandoverApp />)
    expect(cancelButton(doc())).toBeUndefined()
  })

  test('a finished handover says it is closed, so the leaver is free again', async () => {
    openPlan({ getPlan: ok(planIn('done')) })

    const doc = await renderScreen(<HandoverApp />)

    expect(textOf(doc())).toContain(
      'This handover is finished and closed. Priya Shah can be picked as a successor, or get a new handover.',
    )
  })
})
