import { describe, expect, test } from 'vitest'
import { summarizeStep } from '../../../src/platform/steps/summarize-step'

describe('a step in the route log', () => {
  test.each([
    [
      { state: 'running', done: 3, total: 12 },
      { step: 'running', done: 3, total: 12 },
    ],
    [
      { state: 'done', done: 12, total: 12 },
      { step: 'done', done: 12, total: 12 },
    ],
    [
      { state: 'failed', code: 'REFUSED' },
      { step: 'failed', code: 'REFUSED' },
    ],
    [
      { state: 'paused', until: '2026-12-11T22:00:00.000Z' },
      { step: 'paused', until: '2026-12-11T22:00:00.000Z' },
    ],
    [{ state: 'busy' }, { step: 'busy' }],
  ] as const)('%o is logged as %o', (step, line) => {
    expect(summarizeStep(step)).toEqual(line)
  })
})
