import type { Plan } from '../../../src/features/handover/get-plan'
import type { ItemsAnswer } from '../../../src/features/handover/list-items'
import type { Handover } from '../../../src/features/handover/list-handovers'

export const ok = <Value>(value: Value) => ({ ok: true, value })

export const refused = (code: string) => ({ ok: false, code })

export const handover: Handover = {
  id: '7205759403792794000',
  number: 4,
  leaverAccountId: '712020:leaver',
  leaverName: 'Priya Shah',
  preparedBy: '712020:admin',
  status: 'preparing',
}

export const scannedPlan: Plan = {
  handover,
  scan: { finished: true, searched: 12, total: 12, notSearched: [] },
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
}

export const unscannedPlan: Plan = {
  handover: { ...handover, status: 'scanning' },
  scan: { finished: false, searched: 3, total: 12, notSearched: [] },
  products: scannedPlan.products.map(({ product }) => ({ product, total: 0, kinds: [] })),
}

export const jiraItems: ItemsAnswer = {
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
    },
  ],
  next: null,
}

export const jsmItems: ItemsAnswer = {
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
    },
  ],
  next: null,
}

export const confluenceItems: ItemsAnswer = {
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
    },
  ],
  next: null,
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
