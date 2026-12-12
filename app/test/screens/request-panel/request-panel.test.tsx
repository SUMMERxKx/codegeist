import React, { act } from 'react'
import { describe, expect, test } from 'vitest'
import type { PanelHandover, RequestPanel } from '../../../src/features/request/get-request-panel'
import { RequestPanelApp } from '../../../src/screens/request-panel/request-panel-app'
import { searchDelayMs } from '../../../src/screens/ui/use-people-search'
import { fakeBackend, never } from '../backend'
import { ok, refused, states } from '../handover/answers'
import {
  choose,
  ofType,
  press,
  renderScreen,
  textOf,
  titlesOf,
  withText,
  type ForgeDoc,
} from '../ui-kit'
import { bridge, openIn } from '../ui-kit-bridge'

const requestKey = 'ITH-5'

const priya = { accountId: '712020:priya' }
const ines = '712020:ines'

const running: PanelHandover = {
  id: '7205759403792794000',
  number: 4,
  status: 'preparing',
  leaverAccountId: priya.accountId,
  preparedBy: ines,
  people: {
    [priya.accountId]: { name: 'Priya Shah', email: 'priya@example.com' },
    [ines]: { name: 'Ines Garcia', email: 'ines@example.com' },
  },
  items: 22,
  withSuccessor: 17,
  states: states({ ready: 17, choose: 3, by_hand: 2 }),
  pageUrl: null,
  note: null,
  mayOpen: true,
}

const panel = (handover: PanelHandover | null): RequestPanel => ({ requestKey, handover })

const people = [
  {
    accountId: '712020:priya',
    displayName: 'Priya Shah',
    email: 'priya@example.com',
    active: false,
  },
]

let opened = 0

const freshPanel = () => {
  opened += 1
  return <RequestPanelApp key={opened} />
}

const open = async (answers: Record<string, unknown>, inTurn: Record<string, unknown[]> = {}) => {
  openIn({ issue: { key: requestKey, id: '10500' }, project: { key: 'ITH' } })
  const backend = fakeBackend(answers)
  for (const [functionKey, values] of Object.entries(inTurn)) backend.answer(functionKey, ...values)
  const doc = await renderScreen(freshPanel())
  return { backend, doc }
}

const button = (doc: ForgeDoc, words: string) =>
  withText(doc, 'Button', words) ?? withText(doc, 'LoadingButton', words)

const picker = (doc: ForgeDoc) => ofType(doc, 'Select')[0]

const pickPriya = async (doc: () => ForgeDoc) => {
  const onInputChange = picker(doc())?.props['onInputChange']
  if (typeof onInputChange !== 'function') throw new Error('Not a searchable select')
  await act(async () => {
    ;(onInputChange as (value: string) => void)('priya')
    await new Promise((resolve) => setTimeout(resolve, searchDelayMs + 20))
  })
  await choose(picker(doc()), { label: 'Priya Shah', value: priya.accountId })
}

describe('the request panel, before a handover starts', () => {
  test('reads the panel for the request it sits on', async () => {
    const { backend } = await open({ getRequestPanel: ok(panel(null)) })

    expect(backend.calls('getRequestPanel')).toEqual([['getRequestPanel', { requestKey }]])
  })

  test('asks who is leaving, and Start waits until someone is picked', async () => {
    const { doc } = await open({ getRequestPanel: ok(panel(null)) })

    expect(textOf(doc())).toContain('Who is leaving?')
    expect(textOf(doc())).toContain('It stays linked to this request')
    expect(textOf(doc())).toContain('it is linked to this request instead')
    expect(button(doc(), 'Start a handover')?.props['isDisabled']).toBe(true)
  })

  test('people are offered with an email, or an account id when Jira hides it', async () => {
    const { doc } = await open({
      getRequestPanel: ok(panel(null)),
      findPeople: ok([...people, { ...people[0], accountId: '712020:p2', email: null }]),
    })

    await pickPriya(doc)

    expect(picker(doc())?.props['options']).toEqual([
      { label: 'Priya Shah · priya@example.com (deactivated)', value: '712020:priya' },
      { label: 'Priya Shah · 712020:p2 (deactivated)', value: '712020:p2' },
    ])
    expect(button(doc(), 'Start a handover')?.props['isDisabled']).toBe(false)
  })

  test('Start starts the handover for this request and then shows it', async () => {
    const { backend, doc } = await open(
      {
        findPeople: ok(people),
        startHandover: ok({ handoverId: running.id, number: 4, created: true, requestKey }),
      },
      { getRequestPanel: [ok(panel(null)), ok(panel(running))] },
    )
    await pickPriya(doc)

    await press(button(doc(), 'Start a handover'))

    expect(backend.calls('startHandover')).toEqual([
      ['startHandover', { leaverAccountId: priya.accountId, requestKey }],
    ])
    expect(backend.calls('getRequestPanel')).toHaveLength(2)
    expect(textOf(doc())).toContain('HO-4 · Priya Shah · priya@example.com')
    expect(ofType(doc(), 'Select')).toEqual([])
  })

  test('a leaver whose open handover is linked to another request is pointed there', async () => {
    const { doc } = await open({
      getRequestPanel: ok(panel(null)),
      findPeople: ok(people),
      startHandover: ok({ handoverId: '99', number: 2, created: false, requestKey: 'ITH-3' }),
    })
    await pickPriya(doc)

    await press(button(doc(), 'Start a handover'))

    expect(titlesOf(doc(), 'SectionMessage')).toContain('This person already has an open handover')
    expect(textOf(doc())).toContain('HO-2 is already open for them, linked to request ITH-3.')
    await press(button(doc(), 'Open the plan'))
    expect(bridge.navigations).toEqual([
      { target: 'module', moduleKey: 'handover', path: '/handover/99', type: 'same-tab' },
    ])
  })

  test('a refused start says why and keeps the picker', async () => {
    const { doc } = await open({
      getRequestPanel: ok(panel(null)),
      findPeople: ok(people),
      startHandover: refused('NOT_VISIBLE'),
    })
    await pickPriya(doc)

    await press(button(doc(), 'Start a handover'))

    expect(titlesOf(doc(), 'SectionMessage')).toContain('The handover was not started')
    expect(picker(doc())).toBeDefined()
  })
})

describe('the request panel, once a handover is linked', () => {
  test('a running handover shows the saved leaver, its stage and counts, and no picker', async () => {
    const { doc } = await open({ getRequestPanel: ok(panel(running)) })

    const text = textOf(doc())
    expect(withText(doc(), 'Lozenge', 'Preparing')).toBeDefined()
    expect(text).toContain('HO-4 · Priya Shah · priya@example.com')
    expect(text).toContain('Being prepared. Nothing has moved yet.')
    expect(text).toContain(
      '22 items, 17 with a successor. Prepared by Ines Garcia · ines@example.com.',
    )
    expect(text).toContain('The page link appears here once the handover page is written.')
    expect(ofType(doc(), 'Select')).toEqual([])
    expect(ofType(doc(), 'Link')).toEqual([])
  })

  test('a handover another preparer prepares says who, without its plan or a way in', async () => {
    const { doc } = await open({ getRequestPanel: ok(panel({ ...running, mayOpen: false })) })

    expect(withText(doc(), 'Lozenge', 'Preparing')).toBeDefined()
    expect(textOf(doc())).toContain(
      'Prepared by Ines Garcia · ines@example.com. Only they and Jira admins can open the plan.',
    )
    expect(textOf(doc())).not.toContain('with a successor')
    expect(button(doc(), 'Open the plan')).toBeUndefined()
  })

  test('a plan sent back is said to be with its preparer again', async () => {
    const { doc } = await open({ getRequestPanel: ok(panel({ ...running, status: 'sent_back' })) })

    expect(withText(doc(), 'Lozenge', 'Sent back')).toBeDefined()
  })

  test('while scanning it says so, without counts yet', async () => {
    const { doc } = await open({ getRequestPanel: ok(panel({ ...running, status: 'scanning' })) })

    expect(withText(doc(), 'Lozenge', 'Scanning')).toBeDefined()
    expect(textOf(doc())).toContain('Finding what they own.')
    expect(textOf(doc())).not.toContain('with a successor')
  })

  test('Open the plan goes to the plan in the Handover page', async () => {
    const { doc } = await open({ getRequestPanel: ok(panel(running)) })

    await press(button(doc(), 'Open the plan'))

    expect(bridge.navigations).toEqual([
      {
        target: 'module',
        moduleKey: 'handover',
        path: `/handover/${running.id}`,
        type: 'same-tab',
      },
    ])
  })

  test('a finished handover shows its outcome, the page link and the comment on the request', async () => {
    const done: PanelHandover = {
      ...running,
      status: 'done',
      states: states({ moved: 17, by_hand: 2, changed: 1, failed: 0 }),
      pageUrl: 'https://example.atlassian.net/wiki/spaces/IT/pages/300001',
      note: 'added',
    }
    const { doc } = await open({ getRequestPanel: ok(panel(done)) })

    expect(withText(doc(), 'Lozenge', 'Done')).toBeDefined()
    expect(textOf(doc())).toContain('17 moved, 1 skipped, 2 on the checklist, 0 not moved')
    expect(withText(doc(), 'Link', 'Open the handover page')?.props).toMatchObject({
      href: done.pageUrl,
      openNewTab: true,
    })
    expect(textOf(doc())).toContain('on this request as an internal comment, seen only by agents')
    expect(textOf(doc())).not.toContain('The page link appears here')
  })

  test('a comment not added because the writer is not an agent is explained', async () => {
    const { doc } = await open({
      getRequestPanel: ok(panel({ ...running, pageUrl: 'https://x/wiki/p', note: 'not_agent' })),
    })

    expect(textOf(doc())).toContain('is not an agent in this service project')
    expect(textOf(doc())).toContain('never adds it as a public comment')
  })

  test('a comment not added for another reason says an agent can add it by hand', async () => {
    const { doc } = await open({
      getRequestPanel: ok(panel({ ...running, pageUrl: 'https://x/wiki/p', note: 'not_added' })),
    })

    expect(textOf(doc())).toContain('Handover could not add the page link to this request.')
  })

  test('a cancelled handover says so, and a new one can be started from the request', async () => {
    const { doc } = await open({ getRequestPanel: ok(panel({ ...running, status: 'cancelled' })) })

    expect(withText(doc(), 'Lozenge', 'Cancelled')).toBeDefined()
    expect(textOf(doc())).toContain('HO-4 was cancelled before anything moved.')
    expect(textOf(doc())).not.toContain('The page link appears here')
    expect(textOf(doc())).toContain('Who is leaving?')
  })

  test('Refresh reads the panel again', async () => {
    const { doc } = await open(
      {},
      { getRequestPanel: [ok(panel(running)), ok(panel({ ...running, status: 'waiting' }))] },
    )

    await press(button(doc(), 'Refresh'))

    expect(withText(doc(), 'Lozenge', 'Waiting')).toBeDefined()
  })
})

describe('the request panel, when it cannot help', () => {
  test('someone who may not use Handover gets a plain explanation and nothing to press', async () => {
    const { doc } = await open({ getRequestPanel: refused('NOT_ALLOWED') })

    expect(titlesOf(doc(), 'SectionMessage')).toEqual(['You cannot prepare handovers yet'])
    expect(textOf(doc())).toContain('A Jira admin grants the permission in Global permissions.')
    expect(ofType(doc(), 'Button')).toEqual([])
    expect(ofType(doc(), 'Select')).toEqual([])
  })

  test('a deleted request, or one outside a service project, says Handover cannot use it', async () => {
    const { doc } = await open({ getRequestPanel: refused('NOT_VISIBLE') })

    expect(titlesOf(doc(), 'SectionMessage')).toEqual(['Handover cannot use this work item'])
    expect(ofType(doc(), 'Select')).toEqual([])
  })

  test('any other failure says why and can be tried again', async () => {
    const { doc } = await open({}, { getRequestPanel: [refused('RATE_LIMITED'), ok(panel(null))] })

    expect(titlesOf(doc(), 'SectionMessage')).toEqual(['Handover could not read this request'])
    expect(textOf(doc())).toContain('Atlassian asked Handover to slow down.')
    await press(button(doc(), 'Try again'))

    expect(textOf(doc())).toContain('Who is leaving?')
  })

  test('shows it is loading until the request answers', async () => {
    const { doc } = await open({ getRequestPanel: never })

    expect(ofType(doc(), 'Spinner')).toHaveLength(1)
  })

  test('outside a work item it says Handover cannot use it, and asks nothing', async () => {
    openIn({ project: { key: 'ITH' } })
    const backend = fakeBackend({})

    const doc = await renderScreen(freshPanel())

    expect(titlesOf(doc(), 'SectionMessage')).toEqual(['Handover cannot use this work item'])
    expect(backend.call).not.toHaveBeenCalled()
  })
})
