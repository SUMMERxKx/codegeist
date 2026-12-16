import React, { act } from 'react'
import { describe, expect, test, vi } from 'vitest'
import type { SampleSummary } from '../../../src/features/sample/sample-summary'
import { SampleSection } from '../../../src/screens/get-started/sample-section'
import type { Step } from '../../../src/shared/step'
import { fakeBackend, never } from '../backend'
import { ofType, press, renderScreen, textOf, titlesOf, withText, type ForgeDoc } from '../ui-kit'
import { noSample } from './answers'

const madeSample: SampleSummary = {
  job: 'make',
  finished: true,
  made: [
    { type: 'component', count: 1 },
    { type: 'work_item', count: 6 },
    { type: 'filter', count: 1 },
    { type: 'dashboard', count: 1 },
    { type: 'page', count: 2 },
    { type: 'request', count: 1 },
  ],
  places: {
    project: 'Payments (PAY)',
    space: 'IT Operations (IT)',
    serviceProject: 'IT Help (ITH)',
  },
  skipped: [],
  kept: 0,
  notVisible: 0,
  refused: [],
  unresolved: [],
}

const removedSample: SampleSummary = {
  ...noSample,
  job: 'remove',
  finished: true,
  kept: 2,
  notVisible: 1,
  places: madeSample.places,
}

const step = (value: Step) => ({ ok: true, value })

const backendWith = (summary: SampleSummary) =>
  fakeBackend({ getSample: { ok: true, value: summary } })

const button = (doc: ForgeDoc, name: string) => withText(doc, 'LoadingButton', name)

const enabled = (doc: ForgeDoc, name: string) => button(doc, name)?.props['isDisabled'] === false

describe('Try it on yourself', () => {
  test('says what the sample is and that Remove deletes only what it made', async () => {
    backendWith(noSample)

    const doc = await renderScreen(<SampleSection />)

    expect(textOf(doc())).toContain('Makes a small labelled sample owned by you')
    expect(textOf(doc())).toContain('Remove deletes only what the sample made.')
  })

  test('with no sample yet, Create is offered and Remove is not', async () => {
    backendWith(noSample)

    const doc = await renderScreen(<SampleSection />)

    expect(enabled(doc(), 'Create sample')).toBe(true)
    expect(enabled(doc(), 'Remove sample')).toBe(false)
  })

  test('Create asks for slices until done, showing progress, then shows the sample', async () => {
    const backend = backendWith(noSample)
    backend.answer(
      'makeSample',
      step({ state: 'running', done: 3, total: 12 }),
      step({ state: 'done', done: 12, total: 12 }),
    )
    backend.answer('getSample', { ok: true, value: noSample }, { ok: true, value: madeSample })
    const doc = await renderScreen(<SampleSection />)

    await press(button(doc(), 'Create sample'))

    expect(backend.calls('makeSample')).toHaveLength(2)
    expect(textOf(doc())).toContain(
      'Your sample: 1 component, 6 work items, 1 filter, 1 dashboard, 2 pages and 1 request, in Payments (PAY), IT Operations (IT) and IT Help (ITH).',
    )
    expect(enabled(doc(), 'Create sample')).toBe(false)
    expect(enabled(doc(), 'Remove sample')).toBe(true)
  })

  test('while it runs, a progress bar says how far it got and both buttons wait', async () => {
    const backend = backendWith(noSample)
    backend.answer('makeSample', step({ state: 'running', done: 3, total: 12 }), never)
    const doc = await renderScreen(<SampleSection />)

    await press(button(doc(), 'Create sample'))

    const [bar] = ofType(doc(), 'ProgressBar')
    expect(bar?.props).toMatchObject({ value: 0.25, ariaLabel: '3 of 12 made' })
    expect(button(doc(), 'Create sample')?.props['isLoading']).toBe(true)
    expect(enabled(doc(), 'Remove sample')).toBe(false)
  })

  test('before the first answer the bar shows work starting', async () => {
    const backend = backendWith(noSample)
    backend.answer('makeSample', never)
    const doc = await renderScreen(<SampleSection />)

    await press(button(doc(), 'Create sample'))

    expect(ofType(doc(), 'ProgressBar')[0]?.props).toMatchObject({
      isIndeterminate: true,
      value: 0,
    })
  })

  test('Remove runs to the end and says the two pages stay', async () => {
    const backend = backendWith(madeSample)
    backend.answer('removeSample', step({ state: 'done', done: 12, total: 12 }))
    backend.answer('getSample', { ok: true, value: madeSample }, { ok: true, value: removedSample })
    const doc = await renderScreen(<SampleSection />)

    await press(button(doc(), 'Remove sample'))

    expect(backend.calls('removeSample')).toHaveLength(1)
    expect(textOf(doc())).toContain('The sample is removed.')
    expect(textOf(doc())).toContain(
      'The 2 sample pages stay in Confluence. Delete them there when you no longer need them.',
    )
    expect(textOf(doc())).toContain('1 sample object was already gone, or you cannot see it.')
    expect(enabled(doc(), 'Create sample')).toBe(true)
    expect(enabled(doc(), 'Remove sample')).toBe(false)
  })

  test('removing shows its own progress words', async () => {
    const backend = backendWith(madeSample)
    backend.answer('removeSample', step({ state: 'running', done: 5, total: 12 }), never)
    const doc = await renderScreen(<SampleSection />)

    await press(button(doc(), 'Remove sample'))

    expect(ofType(doc(), 'ProgressBar')[0]?.props['ariaLabel']).toBe('5 of 12 removed')
  })

  test('a pause says when it carries on, by itself', async () => {
    const backend = backendWith(noSample)
    const until = new Date(Date.now() + 10 * 60_000).toISOString()
    backend.answer('makeSample', step({ state: 'paused', until }), never)
    const doc = await renderScreen(<SampleSection />)

    await press(button(doc(), 'Create sample'))

    expect(textOf(doc())).toContain(`It carries on by itself at ${until.slice(11, 16)} UTC.`)
    expect(backend.calls('makeSample')).toHaveLength(1)
    expect(ofType(doc(), 'Button')).toHaveLength(0)
  })

  test('a pause far ahead is asked about again within the hour, not lost to a timer overflow', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      const backend = backendWith(noSample)
      backend.answer(
        'makeSample',
        step({ state: 'paused', until: '2999-01-01T00:00:00.000Z' }),
        step({ state: 'done', done: 12, total: 12 }),
      )
      const doc = await renderScreen(<SampleSection />)
      await press(button(doc(), 'Create sample'))
      expect(backend.calls('makeSample')).toHaveLength(1)

      await act(() => vi.advanceTimersByTimeAsync(3_600_000))

      expect(backend.calls('makeSample')).toHaveLength(2)
    } finally {
      vi.useRealTimers()
    }
  })

  test('a pause already over carries on at once', async () => {
    const backend = backendWith(noSample)
    backend.answer(
      'makeSample',
      step({ state: 'paused', until: '2000-01-01T00:00:00.000Z' }),
      step({ state: 'done', done: 12, total: 12 }),
    )
    const doc = await renderScreen(<SampleSection />)

    await press(button(doc(), 'Create sample'))

    expect(backend.calls('makeSample')).toHaveLength(2)
    expect(textOf(doc())).not.toContain('slow down')
  })

  test('someone else running it is said plainly, and this screen waits', async () => {
    const backend = backendWith(noSample)
    backend.answer('makeSample', step({ state: 'busy' }))
    const doc = await renderScreen(<SampleSection />)

    await press(button(doc(), 'Create sample'))

    expect(textOf(doc())).toContain('Someone else is working on the sample right now.')
    expect(button(doc(), 'Create sample')?.props['isLoading']).toBe(true)
  })

  test('a failure says why, and Try again carries on', async () => {
    const backend = backendWith(noSample)
    backend.answer(
      'makeSample',
      step({ state: 'failed', code: 'NOT_ALLOWED' }),
      step({ state: 'done', done: 12, total: 12 }),
    )
    const doc = await renderScreen(<SampleSection />)
    await press(button(doc(), 'Create sample'))
    expect(titlesOf(doc(), 'SectionMessage')).toEqual(['The sample was not finished'])
    expect(textOf(doc())).toContain('You do not have permission for this.')

    await press(withText(doc(), 'Button', 'Try again'))

    expect(backend.calls('makeSample')).toHaveLength(2)
    expect(titlesOf(doc(), 'SectionMessage')).toEqual([])
  })

  test('a refused call is shown as a failure of the step', async () => {
    const backend = backendWith(madeSample)
    backend.answer('removeSample', { ok: false, code: 'PRODUCT_UNAVAILABLE' })
    const doc = await renderScreen(<SampleSection />)

    await press(button(doc(), 'Remove sample'))

    expect(titlesOf(doc(), 'SectionMessage')).toEqual(['The sample was not fully removed'])
    expect(textOf(doc())).toContain('The product did not answer')
  })

  test('what was skipped is listed with the reason and what to do', async () => {
    backendWith({ ...madeSample, skipped: ['NO_PAGE_SPACE', 'NO_SERVICE_PROJECT'] })

    const doc = await renderScreen(<SampleSection />)

    expect(titlesOf(doc(), 'SectionMessage')).toEqual(['Some of the sample was skipped'])
    expect(textOf(doc())).toContain('No pages: choose where handover pages go above')
    expect(textOf(doc())).toContain('No offboarding request: there is no service project')
  })

  test.each([
    ['make', 'Making the sample stopped part way. Create sample carries on from there.'],
    ['remove', 'Removing the sample stopped part way. Remove sample carries on from there.'],
  ] as const)('a %s left part way says so, and both buttons are offered', async (job, words) => {
    backendWith({ ...madeSample, job, finished: false, made: [{ type: 'work_item', count: 2 }] })

    const doc = await renderScreen(<SampleSection />)

    expect(textOf(doc())).toContain(words)
    expect(enabled(doc(), 'Create sample')).toBe(true)
    expect(enabled(doc(), 'Remove sample')).toBe(true)
  })

  test('what Remove was refused is named, with what to do or how to delete it by hand', async () => {
    backendWith({
      ...removedSample,
      made: [
        { type: 'component', count: 1 },
        { type: 'work_item', count: 6 },
      ],
      places: { project: 'Handover Test (HAND)', space: null, serviceProject: null },
      notVisible: 0,
      refused: [
        { type: 'component', count: 1, name: 'Sample Payments API' },
        { type: 'work_item', count: 6, name: 'Payments retry job drops failed webhooks' },
      ],
    })

    const doc = await renderScreen(<SampleSection />)

    expect(titlesOf(doc(), 'SectionMessage')).toEqual(['Some of the sample could not be removed'])
    expect(textOf(doc())).toContain(
      '6 work items in Handover Test (HAND): removing them needs the Delete work items permission in that project, which you do not have.',
    )
    expect(textOf(doc())).toContain('search for labels = handover-sample in Handover Test (HAND)')
    expect(textOf(doc())).toContain(
      'The component "Sample Payments API" in Handover Test (HAND): removing it needs you to administer that project.',
    )
    expect(textOf(doc())).not.toContain('The sample is removed.')
    expect(textOf(doc())).toContain('The 2 sample pages stay in Confluence.')
    expect(enabled(doc(), 'Remove sample')).toBe(true)
  })

  test('what could not be confirmed is said in words, and Remove can look again', async () => {
    backendWith({
      ...removedSample,
      unresolved: [{ type: 'filter', count: 1, name: 'Sample: team sprint filter' }],
    })
    const doc = await renderScreen(<SampleSection />)

    expect(titlesOf(doc(), 'SectionMessage')).toContain(
      'Handover could not confirm part of the sample',
    )
    expect(textOf(doc())).toContain(
      'Making 1 filter, such as "Sample: team sprint filter", was interrupted',
    )
    expect(textOf(doc())).not.toContain('The sample is removed.')
    expect(enabled(doc(), 'Remove sample')).toBe(true)
  })

  test('a filter or dashboard a handover moved away is named, with who can delete it', async () => {
    backendWith({
      ...removedSample,
      made: [
        { type: 'filter', count: 1 },
        { type: 'dashboard', count: 1 },
      ],
      places: { project: 'My Kanban Space (KAN)', space: null, serviceProject: null },
      notVisible: 0,
      refused: [
        { type: 'filter', count: 1, name: 'Sample: team sprint filter' },
        { type: 'dashboard', count: 1, name: 'Sample: team dashboard' },
      ],
    })

    const doc = await renderScreen(<SampleSection />)

    expect(textOf(doc())).toContain(
      'The filter "Sample: team sprint filter": Jira did not let you delete it. If a handover moved it, its new owner can delete it from the Filters page, or a Jira admin can.',
    )
    expect(textOf(doc())).toContain(
      'The dashboard "Sample: team dashboard": Jira lets only its owner delete a dashboard. If a handover moved it, its new owner can delete it from the Dashboards page.',
    )
  })

  test('the kept pages are said even when removing stopped part way', async () => {
    backendWith({ ...removedSample, finished: false, made: [{ type: 'work_item', count: 6 }] })

    const doc = await renderScreen(<SampleSection />)

    expect(textOf(doc())).toContain('Removing the sample stopped part way.')
    expect(textOf(doc())).toContain('The 2 sample pages stay in Confluence.')
  })

  test('a request the service project turned down is listed as skipped, with why', async () => {
    backendWith({ ...madeSample, skipped: ['REQUEST_REFUSED'] })

    const doc = await renderScreen(<SampleSection />)

    expect(textOf(doc())).toContain(
      'No offboarding request: Jira Service Management turned down the request type Handover chose.',
    )
  })

  test('a summary that could not be read says why and offers Try again', async () => {
    const backend = backendWith(noSample)
    backend.answer('getSample', { ok: false, code: 'SCHEMA_NOT_READY' })
    const doc = await renderScreen(<SampleSection />)
    expect(textOf(doc())).toContain('The database is still being set up')
    expect(enabled(doc(), 'Create sample')).toBe(false)

    await press(withText(doc(), 'Button', 'Try again'))

    expect(enabled(doc(), 'Create sample')).toBe(true)
  })
})
