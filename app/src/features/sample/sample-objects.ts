import type { SampleObjectType } from '../../platform/db/sample-records-port'

export type SampleObject = { seq: number; type: SampleObjectType; name: string }

export const sampleLabel = 'handover-sample'

export const requestPrefix = 'Offboarding: '

const workItems = [
  'Payments retry job drops failed webhooks',
  'Rotate the payments API signing key',
  'Write the runbook for card refund failures',
  'Upgrade the payments service to Node 24',
  'Review alert thresholds for checkout latency',
  'Hand over on-call notes for the payments API',
]

export const sampleObjects: readonly SampleObject[] = [
  { seq: 1, type: 'component', name: 'Sample Payments API' },
  ...workItems.map((name, index) => ({ seq: 2 + index, type: 'work_item' as const, name })),
  { seq: 8, type: 'filter', name: 'Sample: team sprint filter' },
  { seq: 9, type: 'dashboard', name: 'Sample: team dashboard' },
  { seq: 10, type: 'page', name: 'Sample: payments API runbook' },
  { seq: 11, type: 'page', name: 'Sample: team onboarding notes' },
  { seq: 12, type: 'request', name: requestPrefix },
]
