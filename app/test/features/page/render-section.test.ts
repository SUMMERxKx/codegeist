import { describe, expect, test } from 'vitest'
import { checklistLimit, type PageContent } from '../../../src/features/page/page-content'
import { pageTitle } from '../../../src/features/page/page-words'
import { renderLaterSection, renderSection } from '../../../src/features/page/render-section'
import { taskKey } from '../../../src/features/page/page-section'
import type { LogAction, LogResult } from '../../../src/platform/db/action-log-port'
import type { ItemType, StoredItem } from '../../../src/platform/db/items-port'
import { states } from '../../screens/handover/answers'

const site = 'https://example.atlassian.net'

const item = (itemType: ItemType, changes: Partial<StoredItem> = {}): StoredItem => ({
  id: '1',
  itemType,
  product: 'jira',
  mode: 'auto',
  refId: '10',
  title: 'Secret title',
  url: null,
  context: {},
  included: true,
  successor: null,
  chosenBy: null,
  note: null,
  status: 'planned',
  reason: null,
  ...changes,
})

const content = (changes: Partial<PageContent> = {}): PageContent => ({
  handover: {
    id: '9',
    number: 12,
    leaverAccountId: '712020:leaver',
    leaverName: 'Priya Shah',
    preparedBy: '712020:preparer',
    status: 'preparing',
    defaultSuccessor: null,
    requestKey: null,
  },
  states: states({}),
  progress: { done: 0, total: 0 },
  approvedBy: null,
  successors: [],
  successorTotal: changes.successors?.length ?? 0,
  checklist: [],
  log: [],
  siteUrl: site,
  writtenAt: Date.parse('2026-12-12T08:30:00Z'),
  ...changes,
})

const render = (changes: Partial<PageContent> = {}, ticked = new Set<string>()) =>
  renderSection(content(changes), ticked)

const withStatus = (
  status: PageContent['handover']['status'],
  changes: Partial<PageContent> = {},
) => render({ ...changes, handover: { ...content().handover, status } })

describe('the summary', () => {
  test.each([
    ['scanning', 'Finding what they own. Nothing has moved yet.'],
    ['preparing', 'Being prepared. Nothing has moved yet.'],
    ['waiting', 'Waiting for a Jira admin to approve. Nothing has moved yet.'],
    ['cancelled', 'Cancelled. Nothing was moved.'],
  ] as const)('a %s handover says so', (status, words) => {
    expect(withStatus(status)).toContain(`<strong>${words}</strong>`)
  })

  test('an applying handover says how far it has got', () => {
    expect(withStatus('applying', { progress: { done: 140, total: 400 } })).toContain(
      'Applying: 140 of 400 done.',
    )
  })

  test('a finished handover counts what moved, the checklist, what was skipped and not moved', () => {
    const counts = states({
      moved: 388,
      by_hand: 10,
      gone: 1,
      not_allowed: 1,
      changed: 3,
      failed: 2,
    })

    expect(withStatus('done', { states: counts })).toContain(
      'Done: 388 moved, 12 on the checklist, 3 skipped, 2 not moved.',
    )
  })

  test('names the leaver, the preparer and the approver, when there is one, and when it was written', () => {
    expect(render()).not.toContain('Approved by')
    const body = render({ approvedBy: '712020:admin' })

    expect(body).toContain(
      'Leaving: <ac:link><ri:user ri:account-id="712020:leaver" /></ac:link>. Prepared by <ac:link><ri:user ri:account-id="712020:preparer" /></ac:link>. Approved by <ac:link><ri:user ri:account-id="712020:admin" /></ac:link>.',
    )
    expect(body).toContain('Last updated 2026-12-12 08:30 UTC.')
  })

  test('the page is titled by number, with the leaver’s name only when it is kept', () => {
    expect(pageTitle({ number: 12, leaverName: 'Priya Shah' })).toBe('Handover HO-12: Priya Shah')
    expect(pageTitle({ number: 12, leaverName: null })).toBe('Handover HO-12')
    expect(pageTitle({ number: 12, leaverName: '' })).toBe('Handover HO-12')
  })
})

describe('who takes what', () => {
  test('dashboard names resolve per reader, while filter and component names never enter page storage', () => {
    const body = render({
      checklist: [
        item('dashboard', { url: `${site}/jira/dashboards/10` }),
        item('filter', { url: '/issues/?filter=10' }),
        item('component_lead', { url: '/browse/PAY', context: { projectKey: 'PAY' } }),
      ],
    })
    expect(body).toContain(
      `<a href="${site}/jira/dashboards/10" data-card-appearance="inline">${site}/jira/dashboards/10</a>`,
    )
    expect(body).toContain(`<a href="${site}/issues/?filter=10">Open saved filter 10 in Jira</a>`)
    expect(body).toContain(`<a href="${site}/browse/PAY">Open component 10 in project PAY</a>`)
    expect(body).not.toContain('Secret title')
    expect(
      render({ siteUrl: null, checklist: [item('dashboard', { url: '/jira/dashboards/10' })] }),
    ).toContain('<a href="/jira/dashboards/10">Open dashboard 10 in Jira</a>')
  })

  test('says nobody is chosen yet when nobody is', () => {
    expect(render()).toContain('<h2>Who takes what</h2><p>No successor has been chosen yet.</p>')
  })

  test('lists a successor’s items with what happened, and says how many more there are', () => {
    const body = render({
      successors: [
        {
          accountId: '712020:sam',
          count: 103,
          items: [
            item('work_item', {
              url: '/browse/PAY-1',
              context: { key: 'PAY-1' },
              status: 'applied',
            }),
            item('filter', { url: '/issues/?filter=10', status: 'changed' }),
            item('dashboard', { url: '/jira/dashboards/10', status: 'failed' }),
          ],
        },
      ],
    })

    expect(body).toContain(
      `<li>Work item: <a href="${site}/browse/PAY-1" data-card-appearance="inline">${site}/browse/PAY-1</a> · moved</li>`,
    )
    expect(body).toContain(
      'Open saved filter 10 in Jira</a> · left alone: someone else owns it now</li>',
    )
    expect(body).toContain(
      `${site}/jira/dashboards/10</a> · not moved: see Still needs a human</li>`,
    )
    expect(body).toContain(
      '<p>And 100 items more, listed on this handover&#39;s plan in Handover.</p>',
    )
    expect(body).not.toContain('Secret title')
  })

  test('a plan with more people than the section holds says how many there are and where the rest is', () => {
    const body = render({
      successors: [{ accountId: 'a', count: 1, items: [item('filter')] }],
      successorTotal: 51,
    })

    expect(body).toContain(
      '<p>51 people take items. The first 1 are here, and the rest follow below the result log.</p>',
    )
    expect(render({ successors: [{ accountId: 'a', count: 1, items: [] }] })).not.toContain(
      'people take items',
    )
  })

  test('a further section names its people and which of them they are', () => {
    const part = (accountId: string) => ({ accountId, count: 1, items: [item('filter')] })
    const later = { number: 2, from: 51, siteUrl: site }

    const body = renderLaterSection({ ...later, parts: [part('a'), part('b')], total: 120 })

    expect(body).toContain('<ac:parameter ac:name="name">handover-2</ac:parameter>')
    expect(body).toContain('<h2>Who takes what, continued</h2>')
    expect(body).toContain('People 51 to 52 of 120.')
    expect(body.match(/<h3>For /g)).toHaveLength(2)
    expect(renderLaterSection({ ...later, parts: [part('a')], total: 51 })).toContain(
      'Person 51 of 51.',
    )
  })

  test('without the site address, links stay relative and plain', () => {
    const body = render({
      siteUrl: null,
      successors: [
        {
          accountId: 'a',
          count: 1,
          items: [item('work_item', { url: '/browse/PAY-1', context: { key: 'PAY-1' } })],
        },
      ],
    })

    expect(body).toContain('<a href="/browse/PAY-1">PAY-1</a>')
  })

  test('an item with a full address keeps it, and one without an address is named by number', () => {
    const body = render({
      successors: [
        {
          accountId: 'a',
          count: 2,
          items: [
            item('project_lead', {
              url: 'https://other.example/browse/X',
              context: { projectKey: 'X' },
            }),
            item('component_lead', { context: {} }),
          ],
        },
      ],
    })

    expect(body).toContain('<a href="https://other.example/browse/X">X</a>')
    expect(body).toContain('<li>Component lead: Open component 10 in project (see Jira)</li>')
  })

  test('Confluence content without a link is linked by its page id', () => {
    const body = render({
      successors: [
        {
          accountId: 'a',
          count: 1,
          items: [item('page', { product: 'confluence', refId: '300001' })],
        },
      ],
    })

    expect(body).toContain(`${site}/wiki/pages/viewpage.action?pageId=300001`)
  })

  test('a note is shown with the item, safely, and a blank note is left out', () => {
    const body = render({
      successors: [
        {
          accountId: 'a',
          count: 2,
          items: [
            item('filter', { note: 'Use <b>this</b> & "that"' }),
            item('dashboard', { note: '  ' }),
          ],
        },
      ],
    })

    expect(body).toContain('<br />Note: Use &lt;b&gt;this&lt;/b&gt; &amp; &quot;that&quot;</li>')
    expect(body).toContain('<li>Dashboard: Open dashboard 10 in Jira</li>')
  })
})

describe('the checklist', () => {
  const manual = (itemType: ItemType, context: StoredItem['context'] = {}) =>
    item(itemType, { mode: 'manual', url: `/x/${itemType}`, context })

  test('every kind says where the job is done', () => {
    const kinds: ItemType[] = [
      'release_driver',
      'blogpost',
      'whiteboard',
      'database',
      'folder',
      'smart_link',
      'space_owner',
      'approval',
      'request',
    ]
    const body = render({
      checklist: kinds.map((kind) => manual(kind, { projectKey: 'PAY', spaceKey: 'IT' })),
    })

    expect(body).toContain('release 10 in PAY</a>. The successor sets themselves as driver')
    expect(body).toContain('space IT</a>. Change the owner in Space settings.')
    expect(body).toContain('Blog post: ')
    expect(body).toContain('Smart link: ')
    expect(body.match(/<ac:task>/g)).toHaveLength(kinds.length + 6)
  })

  test('places blocked by a data policy point to Atlassian Administration', () => {
    const body = render({
      checklist: [
        manual('blocked_project', { projectKey: 'SEC' }),
        manual('blocked_space', { spaceKey: 'HR' }),
      ],
    })

    expect(body).toContain(
      'Policies are in <a href="https://admin.atlassian.com">Atlassian Administration</a>.',
    )
    expect(body).toContain('>SEC</a>')
    expect(body).toContain('>space HR</a>')
  })

  test.each([
    ['not_visible', 'Not moved: the admin applying could not see it.'],
    ['archived', 'Not moved: it is archived.'],
    ['not_allowed', 'Not moved: the admin applying may not change it.'],
    ['failed', 'Not moved: Atlassian turned the change down.'],
  ] as const)('an item %s says why it did not move', (status, words) => {
    expect(render({ checklist: [item('page', { status, product: 'confluence' })] })).toContain(
      `${words} Change the owner from the page’s details.`,
    )
  })

  test('a row with a successor mentions them, and a ticked row stays ticked', () => {
    const row = manual('whiteboard')
    const first = render({ checklist: [{ ...row, successor: '712020:ana' }] })
    const [, body = ''] = /<ac:task-body>([\s\S]*?)<\/ac:task-body>/.exec(first) ?? []

    const again = render(
      { checklist: [{ ...row, successor: '712020:ana' }] },
      new Set([taskKey(body)]),
    )

    expect(body).toContain('For <ac:link><ri:user ri:account-id="712020:ana" /></ac:link>.')
    expect(again).toContain('<ac:task-status>complete</ac:task-status>')
    expect(again.match(/<ac:task-status>complete/g)).toHaveLength(1)
  })

  test('a full checklist points to the plan for the rest', () => {
    const full = Array.from({ length: checklistLimit }, (_, index) =>
      manual('request', { key: `R-${index}` }),
    )

    expect(render({ checklist: full })).toContain('More rows are on this handover’s plan')
    expect(render({ checklist: full.slice(1) })).not.toContain(
      'More rows are on this handover’s plan',
    )
  })
})

describe('the result log', () => {
  test('says nothing changed yet when nothing is logged', () => {
    expect(render()).toContain('<h2>Result log</h2><p>Nothing has been changed yet.</p>')
  })

  const rows: [LogAction, LogResult, string][] = [
    ['move', 'applied', 'Moved'],
    ['move', 'ok', 'Moved'],
    ['move', 'planned', 'Not moved yet'],
    ['move', 'changed', 'Skipped: someone else owned it'],
    ['move', 'not_visible', 'Not moved: not visible'],
    ['move', 'archived', 'Not moved: archived'],
    ['move', 'not_allowed', 'Not moved: not allowed'],
    ['move', 'failed', 'Not moved: turned down'],
    ['choose', 'ok', 'Successor chosen by a person'],
    ['include', 'ok', 'Put back in the plan'],
    ['exclude', 'ok', 'Left out of the plan'],
    ['note', 'ok', 'Note written'],
    ['default', 'ok', 'Default successor set'],
    ['submit', 'ok', 'Submitted for approval'],
    ['send_back', 'ok', 'Sent back to the preparer'],
    ['approve', 'ok', 'Approved'],
    ['retry', 'ok', 'Items not moved tried again'],
    ['check', 'ok', 'Checked again by an admin'],
    ['cancel', 'ok', 'Cancelled'],
  ]

  test.each(rows)('counts %s %s as %s', (action, result, words) => {
    expect(render({ log: [{ action, result, count: 4 }] })).toContain(
      `<tr><td>${words}</td><td>4</td></tr>`,
    )
  })
})
