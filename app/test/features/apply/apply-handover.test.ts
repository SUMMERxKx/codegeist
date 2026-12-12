import { describe, expect, test, vi } from 'vitest'
import { applyHandover, applySliceSize } from '../../../src/features/apply/apply-handover'
import { applyStepKey } from '../../../src/features/apply/apply-cursor'
import { pageVersionMessage } from '../../../src/features/apply/movers'
import { retryFailed } from '../../../src/features/apply/retry-failed'
import type { ItemType } from '../../../src/platform/db/items-port'
import { AppError } from '../../../src/shared/errors'
import type { JiraPort } from '../../../src/platform/atlassian/jira/jira-port'
import type { ConfluencePort } from '../../../src/platform/atlassian/confluence/confluence-port'
import type { Failure } from '../../fakes/failures'
import type { DevSite } from '../../fakes/dev-site'
import { untilSettled } from '../sample/sample-site'
import {
  ana,
  applied,
  approver,
  itemOf,
  itemsOf,
  leaver,
  movedKinds,
  readyToApply,
  sam,
  type ApplySite,
} from './apply-site'

type Calls = {
  read:
    | [product: 'jira', operation: keyof JiraPort]
    | [product: 'confluence', operation: keyof ConfluencePort]
  write:
    | [product: 'jira', operation: keyof JiraPort]
    | [product: 'confluence', operation: keyof ConfluencePort]
}

const callsFor: Record<string, Calls> = {
  project_lead: { read: ['jira', 'getProjectLead'], write: ['jira', 'changeProjectLead'] },
  component_lead: { read: ['jira', 'readComponentLead'], write: ['jira', 'changeComponentLead'] },
  filter: { read: ['jira', 'readFilterOwner'], write: ['jira', 'changeFilterOwner'] },
  dashboard: { read: ['jira', 'readDashboardOwner'], write: ['jira', 'changeDashboardOwner'] },
  work_item: { read: ['jira', 'readAssignees'], write: ['jira', 'assignWorkItems'] },
  page: { read: ['confluence', 'readPage'], write: ['confluence', 'changePageOwner'] },
}

const failNext = (site: DevSite, [product, operation]: Calls['read'], failure: Failure) => {
  if (product === 'jira') site.jira.failNext(operation, failure)
  else site.confluence.failNext(operation, failure)
}

const liveOwners = (site: DevSite) => ({
  project_lead: site.jira.state.projects.find(({ key }) => key === 'PAY')?.lead,
  component_lead: site.jira.state.components.find(({ id }) => id === '10001')?.lead,
  filter: site.jira.state.filters.find(({ id }) => id === '10050')?.owner,
  dashboard: site.jira.state.dashboards.find(({ id }) => id === '10060')?.owner,
  work_item: site.jira.state.workItems
    .filter(({ id }) => id === '10020' || id === '10021')
    .map(({ assignee }) => assignee),
  page: site.confluence.state.pages.find(({ id }) => id === '200001')?.owner,
})

const movesLogged = (site: DevSite) =>
  site.actionLog.state.entries.filter(({ action }) => action === 'move')

const outcome = (site: DevSite, itemType: ItemType) =>
  itemsOf(site, itemType).map(({ status, reason }) => ({ status, reason }))

const settledApply = async (ready: ApplySite) => {
  let steps = await applied(ready)
  while (steps.at(-1)?.state === 'paused') {
    ready.site.clock.advance(60 * 60 * 1000)
    steps = await applied(ready)
  }
  return steps
}

describe('applying a handover', () => {
  test('every kind moves to its successor, read back from the product', async () => {
    const ready = await readyToApply()

    const steps = await applied(ready)

    expect(steps.at(-1)).toMatchObject({ state: 'done' })
    expect(liveOwners(ready.site)).toEqual({
      project_lead: ana,
      component_lead: ana,
      filter: ana,
      dashboard: ana,
      work_item: [ana, ana],
      page: ana,
    })
    expect(
      itemsOf(ready.site)
        .filter(({ mode }) => mode === 'auto')
        .map(({ status }) => status),
    ).toEqual(Array.from({ length: 7 }, () => 'applied'))
    await expect(ready.site.handovers.get(ready.ref.handoverId)).resolves.toMatchObject({
      status: 'done',
    })
  })

  test('each move is logged with who applied it, from the leaver, to the successor', async () => {
    const ready = await readyToApply()

    await applied(ready)

    const filter = itemOf(ready.site, 'filter')
    expect(movesLogged(ready.site).find(({ itemId }) => itemId === filter.id)).toEqual({
      handoverId: ready.ref.handoverId,
      itemId: filter.id,
      actor: approver.accountId,
      action: 'move',
      result: 'applied',
      from: leaver,
      to: ana,
      detail: null,
      via: 'screen',
    })
    expect(movesLogged(ready.site)).toHaveLength(7)
  })

  test('leads move first, then filters, dashboards, work items and pages', async () => {
    const ready = await readyToApply()

    await applied(ready)

    const kindOf = (itemId: string | null) =>
      itemsOf(ready.site).find(({ id }) => id === itemId)?.itemType
    const order = movesLogged(ready.site).map(({ itemId }) => kindOf(itemId))
    expect([...new Set(order)]).toEqual(movedKinds)
  })

  test('a page move writes the next version with a message saying Handover moved it', async () => {
    const ready = await readyToApply()
    const write = vi.spyOn(ready.site.confluence, 'changePageOwner')

    await applied(ready)

    expect(write).toHaveBeenCalledWith(
      expect.objectContaining({ id: '200001', version: 1 }),
      ana,
      pageVersionMessage,
    )
    expect(ready.site.confluence.state.pages.find(({ id }) => id === '200001')?.version).toBe(2)
  })

  describe.each(movedKinds)('a %s the product refuses', (itemType) => {
    const calls = callsFor[itemType] as Calls

    test.each([
      ['refused', { status: 'failed', reason: 'REFUSED' }],
      ['not-allowed', { status: 'not_allowed', reason: 'NOT_ALLOWED' }],
      ['not-visible', { status: 'not_visible', reason: 'NOT_VISIBLE' }],
    ] as const)('on write with %s is not moved, and says why', async (failure, expected) => {
      const ready = await readyToApply()
      failNext(ready.site, calls.write, failure)

      const steps = await applied(ready)

      expect(steps.at(-1)).toMatchObject({ state: 'done' })
      expect(outcome(ready.site, itemType)).toEqual(
        itemsOf(ready.site, itemType).map(() => expected),
      )
      const others = itemsOf(ready.site).filter(
        (item) => item.mode === 'auto' && item.itemType !== itemType,
      )
      expect(others.every(({ status }) => status === 'applied')).toBe(true)
      expect(
        movesLogged(ready.site).filter(({ result }) => result === expected.status),
      ).toHaveLength(itemsOf(ready.site, itemType).length)
    })

    test('on read with not-visible is a row to do by hand, never counted as gone', async () => {
      const ready = await readyToApply()
      failNext(ready.site, calls.read, 'not-visible')

      await applied(ready)

      expect(outcome(ready.site, itemType)).toEqual(
        itemsOf(ready.site, itemType).map(() => ({ status: 'not_visible', reason: 'NOT_VISIBLE' })),
      )
    })

    test('on write with rate-limited pauses, then moves it once, when applying goes on', async () => {
      const ready = await readyToApply()
      failNext(ready.site, calls.write, 'rate-limited')

      await settledApply(ready)

      expect(outcome(ready.site, itemType)).toEqual(
        itemsOf(ready.site, itemType).map(() => ({ status: 'applied', reason: null })),
      )
      expect(movesLogged(ready.site).every(({ result }) => result === 'applied')).toBe(true)
      expect(movesLogged(ready.site)).toHaveLength(7)
    })
  })

  test('a rate limit on the first call of a slice pauses applying until Atlassian allows it', async () => {
    const ready = await readyToApply()
    ready.site.jira.failNext('getProjectLead', 'rate-limited')

    const steps = await applied(ready)

    expect(steps.at(-1)).toMatchObject({ state: 'paused' })
    expect(itemOf(ready.site, 'project_lead').status).toBe('planned')
  })

  test('an outage stops the slice without a verdict on the item, and Try again goes on', async () => {
    const ready = await readyToApply()
    ready.site.jira.failNext('getProjectLead', 'unavailable')

    await expect(applied(ready)).resolves.toEqual([
      { state: 'failed', code: 'PRODUCT_UNAVAILABLE' },
    ])
    expect(itemOf(ready.site, 'project_lead').status).toBe('planned')

    await expect(applied(ready)).resolves.toContainEqual(expect.objectContaining({ state: 'done' }))
    expect(itemOf(ready.site, 'project_lead').status).toBe('applied')
  })

  test('an item someone else owns now is skipped as changed, and left with them', async () => {
    const ready = await readyToApply()
    const filter = ready.site.jira.state.filters.find(({ id }) => id === '10050')
    if (filter) filter.owner = sam

    await applied(ready)

    expect(outcome(ready.site, 'filter')).toEqual([{ status: 'changed', reason: null }])
    expect(liveOwners(ready.site).filter).toBe(sam)
    expect(movesLogged(ready.site)).toContainEqual(
      expect.objectContaining({ result: 'changed', from: sam, to: ana }),
    )
  })

  test('an item that already has its successor is marked moved without writing', async () => {
    const ready = await readyToApply()
    const dashboard = ready.site.jira.state.dashboards.find(({ id }) => id === '10060')
    if (dashboard) dashboard.owner = ana
    const write = vi.spyOn(ready.site.jira, 'changeDashboardOwner')

    await applied(ready)

    expect(write).not.toHaveBeenCalled()
    expect(outcome(ready.site, 'dashboard')).toEqual([{ status: 'applied', reason: null }])
  })

  test('an archived page, or one the admin may not edit, is left for the checklist', async () => {
    const ready = await readyToApply()
    ready.site.confluence.state.pages = ready.site.confluence.state.pages.map((page) =>
      page.id === '200001' ? { ...page, status: 'archived' } : page,
    )

    await applied(ready)

    expect(outcome(ready.site, 'page')).toEqual([{ status: 'archived', reason: null }])
    expect(liveOwners(ready.site).page).toBe(leaver)
  })

  test('a page the admin cannot edit goes to the checklist as not allowed', async () => {
    const ready = await readyToApply()
    ready.site.confluence.state.pages = ready.site.confluence.state.pages.map((page) =>
      page.id === '200001' ? { ...page, canEdit: false } : page,
    )

    await applied(ready)

    expect(outcome(ready.site, 'page')).toEqual([{ status: 'not_allowed', reason: null }])
  })

  test('a page that changed between the read and the write is read again and written once more', async () => {
    const ready = await readyToApply()
    ready.site.confluence.failNext('changePageOwner', 'conflict')

    await applied(ready)

    expect(outcome(ready.site, 'page')).toEqual([{ status: 'applied', reason: null }])
  })

  test('a page that clashes twice is not moved, and can be tried again later', async () => {
    const ready = await readyToApply()
    ready.site.confluence.failNext('changePageOwner', 'conflict')
    ready.site.confluence.failNext('changePageOwner', 'conflict')

    await applied(ready)

    expect(outcome(ready.site, 'page')).toEqual([{ status: 'failed', reason: 'CONFLICT' }])
  })

  test('a write the product accepts but does not keep is not counted as moved', async () => {
    const ready = await readyToApply()
    vi.spyOn(ready.site.jira, 'changeFilterOwner').mockResolvedValue(undefined)

    await applied(ready)

    expect(outcome(ready.site, 'filter')).toEqual([{ status: 'failed', reason: 'UNKNOWN' }])
  })

  test('a limit hit while reading back leaves the item to be read again, which finds it moved', async () => {
    const ready = await readyToApply()
    const read = vi.spyOn(ready.site.jira, 'readDashboardOwner')
    read.mockResolvedValueOnce(leaver).mockRejectedValueOnce(new AppError('RATE_LIMITED', 1))
    const write = vi.spyOn(ready.site.jira, 'changeDashboardOwner')

    await settledApply(ready)

    expect(write).toHaveBeenCalledTimes(1)
    expect(outcome(ready.site, 'dashboard')).toEqual([{ status: 'applied', reason: null }])
  })

  test('a read back the product refuses is recorded with its reason', async () => {
    const ready = await readyToApply()
    vi.spyOn(ready.site.jira, 'readDashboardOwner')
      .mockResolvedValueOnce(leaver)
      .mockRejectedValueOnce(new AppError('NOT_ALLOWED'))

    await applied(ready)

    expect(outcome(ready.site, 'dashboard')).toEqual([
      { status: 'not_allowed', reason: 'NOT_ALLOWED' },
    ])
  })

  test('a successor who stopped passing the checks is not given anything', async () => {
    const ready = await readyToApply()
    ready.site.jira.state.users = ready.site.jira.state.users.map((user) =>
      user.accountId === ana ? { ...user, active: false } : user,
    )

    await applied(ready)

    expect(
      itemsOf(ready.site)
        .filter(({ mode }) => mode === 'auto')
        .map(({ status, reason }) => [status, reason]),
    ).toEqual(Array.from({ length: 7 }, () => ['failed', 'inactive']))
    expect(liveOwners(ready.site).filter).toBe(leaver)
  })

  describe('work items', () => {
    test('move in one bulk task per successor, waiting for the task to end', async () => {
      const ready = await readyToApply()
      const [, second] = itemsOf(ready.site, 'work_item')
      await ready.site.items.choose(ready.ref.handoverId, second?.id ?? '', sam)
      ready.site.jira.bulk.runningPolls = 2

      const steps = await applied(ready)

      expect(steps.at(-1)).toMatchObject({ state: 'done' })
      expect(
        ready.site.jira.bulk.tasks.map(({ workItemIds, accountId }) => [workItemIds, accountId]),
      ).toEqual([
        [['10020'], ana],
        [['10021'], sam],
      ])
      expect(liveOwners(ready.site).work_item).toEqual([ana, sam])
    })

    test('an item the task refuses stays with the leaver, and says Jira refused it', async () => {
      const ready = await readyToApply()
      vi.spyOn(ready.site.jira, 'readBulkTask').mockResolvedValue({
        state: 'finished',
        refused: ['10021'],
      })

      await applied(ready)

      expect(outcome(ready.site, 'work_item')).toEqual([
        { status: 'failed', reason: 'UNKNOWN' },
        { status: 'failed', reason: 'REFUSED' },
      ])
    })

    test('an item in an archived project, or hidden from the admin, is not visible', async () => {
      const ready = await readyToApply()
      ready.site.jira.state.projects = ready.site.jira.state.projects.map((project) => ({
        ...project,
        archived: true,
      }))

      await applied(ready)

      expect(outcome(ready.site, 'work_item')).toEqual([
        { status: 'not_visible', reason: 'NOT_VISIBLE' },
        { status: 'not_visible', reason: 'NOT_VISIBLE' },
      ])
    })

    test('an item someone else took over is skipped, and the rest still move', async () => {
      const ready = await readyToApply()
      const first = ready.site.jira.state.workItems.find(({ id }) => id === '10020')
      if (first) first.assignee = sam

      await applied(ready)

      expect(outcome(ready.site, 'work_item')).toEqual([
        { status: 'changed', reason: null },
        { status: 'applied', reason: null },
      ])
      expect(ready.site.jira.bulk.tasks.map(({ workItemIds }) => workItemIds)).toEqual([['10021']])
    })
  })

  test('a closed tab leaves applying where it stopped, and Continue moves nothing twice', async () => {
    const ready = await readyToApply()
    ready.site.clock.tickMs = 5_000

    const first = await applyHandover(ready.site, approver, ready.ref)
    expect(first).toMatchObject({ state: 'running' })
    const movedSoFar = itemsOf(ready.site).filter(({ status }) => status !== 'planned').length
    expect(movedSoFar).toBeGreaterThan(0)
    expect(movedSoFar).toBeLessThan(7)

    const rest = await untilSettled(() => applyHandover(ready.site, approver, ready.ref))

    expect(rest.at(-1)).toMatchObject({ state: 'done', done: 7, total: 7 })
    expect(
      ready.site.items.state.rows
        .filter(({ mode }) => mode === 'auto')
        .map(({ attempts }) => attempts),
    ).toEqual(Array.from({ length: 7 }, () => 1))
    expect(movesLogged(ready.site)).toHaveLength(7)
  })

  test('while one admin’s tab is applying, another’s waits as busy', async () => {
    const ready = await readyToApply()
    await ready.site.steps.takeLease(applyStepKey(ready.ref.handoverId), {
      owner: 'another tab',
      now: ready.site.clock.now(),
      until: ready.site.clock.now() + 60_000,
    })

    await expect(applyHandover(ready.site, approver, ready.ref)).resolves.toEqual({
      state: 'busy',
    })
  })

  test('items not moved can be tried again, and only those move', async () => {
    const ready = await readyToApply()
    ready.site.jira.failNext('changeFilterOwner', 'refused')
    await applied(ready)
    expect(outcome(ready.site, 'filter')).toEqual([{ status: 'failed', reason: 'REFUSED' }])

    await expect(retryFailed(ready.site, approver, ready.ref)).resolves.toEqual({ retried: 1 })
    await applied(ready)

    expect(outcome(ready.site, 'filter')).toEqual([{ status: 'applied', reason: null }])
    expect(liveOwners(ready.site).filter).toBe(ana)
    expect(itemOf(ready.site, 'dashboard')).toMatchObject({ status: 'applied' })
    expect(
      ready.site.items.state.rows.find(({ itemType }) => itemType === 'dashboard')?.attempts,
    ).toBe(1)
    expect(ready.site.actionLog.state.entries.filter(({ action }) => action === 'retry')).toEqual([
      expect.objectContaining({ actor: approver.accountId, result: 'ok' }),
    ])
    await expect(ready.site.handovers.get(ready.ref.handoverId)).resolves.toMatchObject({
      status: 'done',
    })
  })

  test('excluded and checklist items are never touched', async () => {
    const ready = await readyToApply()
    const dashboard = itemOf(ready.site, 'dashboard')
    ready.site.items.state.rows = ready.site.items.state.rows.map((row) =>
      row.id === dashboard.id ? { ...row, included: false } : row,
    )
    const write = vi.spyOn(ready.site.jira, 'changeDashboardOwner')

    await applied(ready)

    expect(write).not.toHaveBeenCalled()
    expect(itemOf(ready.site, 'dashboard').status).toBe('planned')
    expect(itemOf(ready.site, 'whiteboard').status).toBe('planned')
  })

  test('only an applying handover can be applied, and an unknown one is not visible', async () => {
    const ready = await readyToApply()
    await applied(ready)

    await expect(applyHandover(ready.site, approver, ready.ref)).rejects.toMatchObject({
      code: 'INVALID_INPUT',
    })
    await expect(applyHandover(ready.site, approver, { handoverId: '9' })).rejects.toMatchObject({
      code: 'NOT_VISIBLE',
    })
  })

  test('a slice moves at most a few items of one kind before saving its place', () => {
    expect(applySliceSize).toBeLessThanOrEqual(20)
  })
})

describe('retrying items not moved', () => {
  test('only a finished handover can be retried, and an unknown one is not visible', async () => {
    const ready = await readyToApply()

    await expect(retryFailed(ready.site, approver, ready.ref)).rejects.toMatchObject({
      code: 'INVALID_INPUT',
    })
    await expect(retryFailed(ready.site, approver, { handoverId: '9' })).rejects.toMatchObject({
      code: 'NOT_VISIBLE',
    })
  })

  test('with nothing to retry, nothing restarts and nothing is logged', async () => {
    const ready = await readyToApply()
    await applied(ready)

    await expect(retryFailed(ready.site, approver, ready.ref)).resolves.toEqual({ retried: 0 })

    await expect(ready.site.handovers.get(ready.ref.handoverId)).resolves.toMatchObject({
      status: 'done',
    })
    expect(ready.site.actionLog.state.entries.filter(({ action }) => action === 'retry')).toEqual(
      [],
    )
  })

  test('while someone is still applying, Retry waits and says nothing was retried', async () => {
    const ready = await readyToApply()
    ready.site.jira.failNext('changeFilterOwner', 'refused')
    await applied(ready)
    await ready.site.steps.takeLease(applyStepKey(ready.ref.handoverId), {
      owner: 'another tab',
      now: ready.site.clock.now(),
      until: ready.site.clock.now() + 60_000,
    })

    await expect(retryFailed(ready.site, approver, ready.ref)).resolves.toEqual({ retried: 0 })
    expect(itemOf(ready.site, 'filter')).toMatchObject({ status: 'failed' })
  })
})
