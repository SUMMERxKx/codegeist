import { describe, expect, test, vi } from 'vitest'
import { checkAgain } from '../../../src/features/apply/check-again'
import { checkPlan } from '../../../src/features/apply/check-plan'
import { previewStepKey } from '../../../src/features/apply/preview-cursor'
import { getPlan } from '../../../src/features/handover/get-plan'
import {
  ana,
  approver,
  checked,
  itemOf,
  itemsOf,
  leaver,
  otherAdmin,
  preparedSite,
  sam,
  submitted,
  type ApplySite,
} from './apply-site'

const waitingSite = async (): Promise<ApplySite> => {
  const prepared = await preparedSite()
  await submitted(prepared)
  return prepared
}

const states = async ({ site, ref }: ApplySite) =>
  (await getPlan(site, approver, ref)).review.states

describe('the fresh sweep before approval', () => {
  test('with nothing changed, every item is ready and the sweep is the approver’s', async () => {
    const waiting = await waitingSite()

    const steps = await checked(waiting)

    expect(steps.at(-1)).toMatchObject({ state: 'done' })
    const plan = await getPlan(waiting.site, approver, waiting.ref)
    expect(plan.preview).toEqual({
      by: approver.accountId,
      finished: true,
      appeared: 0,
      notSearched: [],
    })
    expect(plan.review.states).toMatchObject({
      ready: 7,
      choose: 0,
      refused: 0,
      changed: 0,
      gone: 0,
    })
  })

  test('items new since the scan are counted and wait for a successor', async () => {
    const waiting = await waitingSite()
    waiting.site.jira.state.filters.push({
      id: '777',
      name: 'New filter',
      owner: leaver,
      projectId: null,
    })

    await checked(waiting)

    const plan = await getPlan(waiting.site, approver, waiting.ref)
    expect(plan.preview.appeared).toBe(1)
    expect(plan.review.states.choose).toBe(1)
    expect(itemsOf(waiting.site, 'filter').find(({ refId }) => refId === '777')).toMatchObject({
      successor: null,
      status: 'planned',
    })
  })

  test('an item someone else owns now is flagged as changed', async () => {
    const waiting = await waitingSite()
    const filter = waiting.site.jira.state.filters.find(({ id }) => id === '10050')
    if (filter) filter.owner = sam

    await checked(waiting)

    expect(itemOf(waiting.site, 'filter')).toMatchObject({ status: 'changed', reason: null })
    await expect(states(waiting)).resolves.toMatchObject({ changed: 1 })
  })

  test('an item that vanished, or that the admin cannot see, is not visible, never gone', async () => {
    const waiting = await waitingSite()
    waiting.site.jira.state.dashboards = []

    await checked(waiting)

    expect(itemOf(waiting.site, 'dashboard')).toMatchObject({
      status: 'not_visible',
      reason: 'NOT_VISIBLE',
    })
    await expect(states(waiting)).resolves.toMatchObject({ gone: 1 })
  })

  test('what this admin cannot change, or what is archived, is named before approval', async () => {
    const waiting = await waitingSite()
    waiting.site.jira.failNext('readComponentLead', 'not-allowed')
    waiting.site.confluence.state.pages = waiting.site.confluence.state.pages.map((page) =>
      page.id === '200001' ? { ...page, status: 'archived' } : page,
    )

    await checked(waiting)

    expect(itemOf(waiting.site, 'component_lead')).toMatchObject({
      status: 'not_allowed',
      reason: 'NOT_ALLOWED',
    })
    expect(itemOf(waiting.site, 'page')).toMatchObject({ status: 'archived' })
    await expect(states(waiting)).resolves.toMatchObject({ not_allowed: 1, gone: 1 })
  })

  test('a successor who no longer passes the checks is flagged for a fix', async () => {
    const waiting = await waitingSite()
    waiting.site.jira.state.users = waiting.site.jira.state.users.map((user) =>
      user.accountId === ana ? { ...user, active: false } : user,
    )

    await checked(waiting)

    expect(itemOf(waiting.site, 'filter')).toMatchObject({ status: 'planned', reason: 'inactive' })
    await expect(states(waiting)).resolves.toMatchObject({ refused: 7, ready: 0 })
  })

  test('an item already with its successor stays ready', async () => {
    const waiting = await waitingSite()
    const filter = waiting.site.jira.state.filters.find(({ id }) => id === '10050')
    if (filter) filter.owner = ana

    await checked(waiting)

    expect(itemOf(waiting.site, 'filter')).toMatchObject({ status: 'planned', reason: null })
  })

  test('a flag from an earlier sweep clears when the item is fine again', async () => {
    const waiting = await waitingSite()
    const filter = waiting.site.jira.state.filters.find(({ id }) => id === '10050')
    if (filter) filter.owner = sam
    await checked(waiting)
    if (filter) filter.owner = leaver

    await checkAgain(waiting.site, waiting.ref)
    await checked(waiting)

    expect(itemOf(waiting.site, 'filter')).toMatchObject({ status: 'planned', reason: null })
  })

  test('work items are read in one reconciled batch', async () => {
    const waiting = await waitingSite()
    const read = vi.spyOn(waiting.site.jira, 'readAssignees')

    await checked(waiting)

    expect(read.mock.calls).toEqual([[['10020', '10021']]])
  })

  test('searches the admin cannot run are named, not counted as finding nothing', async () => {
    const waiting = await waitingSite()
    waiting.site.jira.failNext('findFiltersOwnedBy', 'not-allowed')

    await checked(waiting)

    const plan = await getPlan(waiting.site, approver, waiting.ref)
    expect(plan.preview.notSearched).toEqual([{ collector: 'filters', reason: 'NOT_ALLOWED' }])
  })

  test('a rate limit pauses the sweep, which then goes on', async () => {
    const waiting = await waitingSite()
    waiting.site.jira.failNext('listProjects', 'rate-limited')

    const first = await checkPlan(waiting.site, approver, waiting.ref)
    waiting.site.clock.advance(60 * 60 * 1000)
    const rest = await checked(waiting)

    expect(first).toMatchObject({ state: 'paused' })
    expect(rest.at(-1)).toMatchObject({ state: 'done' })
  })

  test('a limit after some progress ends the slice and keeps what was checked', async () => {
    const waiting = await waitingSite()
    waiting.site.jira.failNext('readFilterOwner', 'rate-limited')

    const steps = await checked(waiting)

    expect(steps.at(-1)).toMatchObject({ state: 'done' })
    expect(itemOf(waiting.site, 'filter')).toMatchObject({ status: 'planned', reason: null })
  })

  test('the sweep is logged once, as a check by the admin who ran it', async () => {
    const waiting = await waitingSite()

    await checked(waiting)
    await checked(waiting)

    expect(waiting.site.actionLog.state.entries.filter(({ action }) => action === 'check')).toEqual(
      [expect.objectContaining({ actor: approver.accountId, result: 'ok', itemId: null })],
    )
  })

  test('another admin who opens the plan sweeps again as themselves', async () => {
    const waiting = await waitingSite()
    await checked(waiting)

    await checked(waiting, otherAdmin)

    const plan = await getPlan(waiting.site, approver, waiting.ref)
    expect(plan.preview.by).toBe(otherAdmin.accountId)
  })

  test('Check again starts the sweep over, unless someone is sweeping', async () => {
    const waiting = await waitingSite()
    await checked(waiting)

    await expect(checkAgain(waiting.site, waiting.ref)).resolves.toEqual({ restarted: true })
    await expect(getPlan(waiting.site, approver, waiting.ref)).resolves.toMatchObject({
      preview: { finished: false },
    })
    await waiting.site.steps.takeLease(previewStepKey(waiting.ref.handoverId), {
      owner: 'someone',
      now: waiting.site.clock.now(),
      until: waiting.site.clock.now() + 60_000,
    })
    await expect(checkAgain(waiting.site, waiting.ref)).resolves.toEqual({ restarted: false })
  })

  test('only a plan waiting for approval is swept, and an unknown one is not visible', async () => {
    const prepared = await preparedSite()

    await expect(checkPlan(prepared.site, approver, prepared.ref)).rejects.toMatchObject({
      code: 'INVALID_INPUT',
    })
    await expect(checkAgain(prepared.site, prepared.ref)).rejects.toMatchObject({
      code: 'INVALID_INPUT',
    })
    await expect(checkPlan(prepared.site, approver, { handoverId: '9' })).rejects.toMatchObject({
      code: 'NOT_VISIBLE',
    })
    await expect(checkAgain(prepared.site, { handoverId: '9' })).rejects.toMatchObject({
      code: 'NOT_VISIBLE',
    })
  })
})
