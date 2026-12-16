import type { Plan } from '../../../src/features/handover/get-plan'
import type { StateCounts } from '../../../src/features/handover/item-state'
import type { ItemsAnswer } from '../../../src/features/handover/list-items'
import type { Handover } from '../../../src/features/handover/list-handovers'

export const ok = <Value>(value: Value) => ({ ok: true, value })

export const refused = (code: string) => ({ ok: false, code })

export const sam = '712020:sam'
export const ana = '712020:ana'
export const bo = '712020:bo'

export const handover: Handover = {
  id: '7205759403792794000',
  number: 4,
  leaverAccountId: '712020:leaver',
  leaverName: 'Priya Shah',
  preparedBy: '712020:admin',
  status: 'preparing',
  defaultSuccessor: null,
  requestKey: null,
}

export const states = (counts: Partial<StateCounts>): StateCounts => ({
  ready: 0,
  choose: 0,
  refused: 0,
  failed: 0,
  excluded: 0,
  by_hand: 0,
  moved: 0,
  changed: 0,
  gone: 0,
  not_allowed: 0,
  ...counts,
})

const planned = {
  included: true,
  chosenBy: null,
  note: null,
  status: 'planned',
  reason: null,
} as const

export const admin = '712020:admin'

export const people = {
  [admin]: { name: 'Ines Garcia', email: 'ines@example.com' },
  [sam]: { name: 'Sam Okafor', email: 'sam@example.com' },
  [ana]: { name: 'Ana Silva', email: null },
  [bo]: { name: 'Bo Chen', email: 'bo@example.com' },
}

export const scannedPlan: Plan = {
  hasSampleRows: false,
  handover,
  role: 'admin',
  hidden: 0,
  sentBack: null,
  scan: { finished: true, searched: 12, total: 12, notSearched: [] },
  suggest: { finished: true, team: 'found' },
  products: [
    {
      product: 'jira',
      total: 9,
      kinds: [
        { product: 'jira', itemType: 'component_lead', mode: 'auto', count: 1 },
        { product: 'jira', itemType: 'dashboard', mode: 'auto', count: 1 },
        { product: 'jira', itemType: 'filter', mode: 'auto', count: 1 },
        { product: 'jira', itemType: 'work_item', mode: 'auto', count: 6 },
      ],
    },
    {
      product: 'confluence',
      total: 2,
      kinds: [{ product: 'confluence', itemType: 'page', mode: 'auto', count: 2 }],
    },
    {
      product: 'jsm',
      total: 1,
      kinds: [{ product: 'jsm', itemType: 'request', mode: 'manual', count: 1 }],
    },
  ],
  review: {
    states: states({ ready: 10, choose: 1, by_hand: 1 }),
    successors: [
      { accountId: sam, count: 6 },
      { accountId: ana, count: 4 },
    ],
    successorTotal: 2,
    people,
    mark: '3',
    throughAi: { count: 0, latest: [] },
  },
  preview: { by: null, finished: false, appeared: 0, notSearched: [] },
  apply: { done: 0, total: 10 },
  page: { written: false, url: null, spaceChosen: true },
}

export const unscannedPlan: Plan = {
  hasSampleRows: false,
  handover: { ...handover, status: 'scanning' },
  role: 'admin',
  hidden: 0,
  sentBack: null,
  scan: { finished: false, searched: 3, total: 12, notSearched: [] },
  suggest: { finished: false, team: null },
  products: scannedPlan.products.map(({ product }) => ({ product, total: 0, kinds: [] })),
  review: {
    states: states({}),
    successors: [],
    successorTotal: 0,
    people: {},
    mark: '0',
    throughAi: { count: 0, latest: [] },
  },
  preview: scannedPlan.preview,
  apply: { done: 0, total: 0 },
  page: { written: false, url: null, spaceChosen: true },
}

export const jiraItems: ItemsAnswer = {
  hidden: 0,
  items: [
    {
      id: '11',
      itemType: 'component_lead',
      product: 'jira',
      mode: 'auto',
      refId: '10001',
      title: 'Sample Payments API',
      url: '/browse/PAY',
      context: { projectKey: 'PAY' },
      ...planned,
      successor: null,
      takesSuccessor: true,
      suggestions: [],
      state: 'choose',
    },
    {
      id: '12',
      itemType: 'work_item',
      product: 'jira',
      mode: 'auto',
      refId: '10020',
      title: 'PAY-1 Rotate the payments API signing key',
      url: '/browse/PAY-1',
      context: { key: 'PAY-1' },
      ...planned,
      successor: sam,
      chosenBy: 'suggestion',
      state: 'ready',
      takesSuccessor: true,
      suggestions: [
        {
          accountId: sam,
          score: 9,
          reasons: [
            { kind: 'commented', source: 'jira', points: 6, count: 2, place: null },
            { kind: 'leads_project', source: 'jira', points: 3, count: 0, place: 'PAY' },
          ],
        },
        {
          accountId: ana,
          score: 7,
          reasons: [
            { kind: 'same_team', source: 'teamwork_graph', points: 4, count: 0, place: null },
            { kind: 'commented', source: 'jira', points: 3, count: 1, place: null },
          ],
        },
        {
          accountId: bo,
          score: 2,
          reasons: [
            { kind: 'active_in_project', source: 'jira', points: 2, count: 0, place: 'PAY' },
          ],
        },
      ],
    },
  ],
  next: null,
  people,
}

export const jsmItems: ItemsAnswer = {
  hidden: 0,
  items: [
    {
      id: '21',
      itemType: 'request',
      product: 'jsm',
      mode: 'manual',
      refId: '10500',
      title: 'ITH-5 Offboarding: Priya Shah',
      url: '/browse/ITH-5',
      context: { key: 'ITH-5' },
      ...planned,
      successor: null,
      takesSuccessor: false,
      suggestions: [],
      state: 'by_hand',
    },
  ],
  next: null,
  people: {},
}

export const confluenceItems: ItemsAnswer = {
  hidden: 0,
  items: [
    {
      id: '31',
      itemType: 'page',
      product: 'confluence',
      mode: 'auto',
      refId: '300001',
      title: 'Sample: payments API runbook',
      url: null,
      context: { spaceKey: 'IT' },
      ...planned,
      successor: ana,
      chosenBy: 'default',
      state: 'ready',
      takesSuccessor: true,
      suggestions: [
        {
          accountId: ana,
          score: 0,
          reasons: [
            { kind: 'default_successor', source: 'handover', points: 0, count: 0, place: null },
          ],
        },
      ],
    },
  ],
  next: null,
  people: { [ana]: people[ana] },
}

export const itemsFor = (payload: unknown) => {
  const { product } = payload as { product: string }
  const byProduct: Record<string, ItemsAnswer> = {
    jira: jiraItems,
    confluence: confluenceItems,
    jsm: jsmItems,
  }
  return ok(byProduct[product])
}
