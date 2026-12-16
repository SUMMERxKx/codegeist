import { expect, test } from 'vitest'
import { applyHandover } from '../../../src/features/apply/apply-handover'
import { applyStepKey, type ApplyCursor } from '../../../src/features/apply/apply-cursor'
import {
  unconfirmedPauseSeconds,
  unconfirmedWaitMs,
} from '../../../src/features/apply/move-work-items'
import { retryFailed } from '../../../src/features/apply/retry-failed'
import { editItem } from '../../../src/features/review/edit-item'
import { getSampleSummary } from '../../../src/features/sample/sample-summary'
import { siteAdmin } from '../../fakes/dev-site'
import { makeSlice, readySite, removeSlice, untilSettled } from '../sample/sample-site'
import {
  ana,
  applied,
  approved,
  approver,
  checked,
  itemOf,
  itemsOf,
  preparedSite,
  readyToApply,
  sam,
  submitted,
  type ApplySite,
} from './apply-site'

const gate = () => {
  let release!: () => void
  const promise = new Promise<void>((resolve) => {
    release = resolve
  })
  return { promise, release }
}

test('C: approval cannot pass a preparer edit that is still writing the plan', async () => {
  const ready = await preparedSite()
  const { site, ref } = ready
  const filter = itemOf(site, 'filter')
  await site.items.save(ref.handoverId, 'preparer', [filter])
  const entered = gate(),
    resume = gate()
  const choose = site.items.choose
  site.items.choose = async (...args) => {
    entered.release()
    await resume.promise
    return choose(...args)
  }
  const saving = editItem(
    site,
    { ...approver, role: 'preparer' },
    { ...ref, itemId: filter.id, edit: { field: 'successor', accountId: sam } },
  )
  await entered.promise
  try {
    await expect(submitted(ready)).rejects.toMatchObject({ code: 'CONFLICT' })
    expect((await site.handovers.get(ref.handoverId))?.status).toBe('preparing')
    expect(itemOf(site, 'filter').successor).toBe(ana)
  } finally {
    resume.release()
  }
  expect((await saving).saved).toBe(true)
  await submitted(ready)
  await checked(ready)
  expect(await approved(ready)).toEqual({ approved: true })
  await expect(
    editItem(
      site,
      { ...approver, role: 'preparer' },
      { ...ref, itemId: filter.id, edit: { field: 'successor', accountId: ana } },
    ),
  ).rejects.toMatchObject({ code: 'INVALID_INPUT' })
  await applied(ready)
  expect(site.jira.state.filters.find(({ id }) => id === filter.refId)?.owner).toBe(sam)
})

test.each(['task checkpoint', 'final checkpoint'] as const)(
  'D: losing the %s never submits an accepted Jira task twice',
  async (boundary) => {
    const ready = await readyToApply()
    const { site, ref } = ready
    site.jira.bulk.runningPolls = 100
    const save = site.steps.save
    let acceptedSaves = 0
    site.steps.save = async (key, owner, saved) => {
      const cursor = saved.cursor as Partial<ApplyCursor>
      if (key.phase === 'apply' && cursor.bulk?.taskId) {
        acceptedSaves += 1
        if (acceptedSaves === (boundary === 'task checkpoint' ? 1 : 2))
          throw new Error('lost checkpoint')
      }
      return save(key, owner, saved)
    }
    await expect(applyHandover(site, approver, ref)).rejects.toThrow('lost checkpoint')
    expect(site.jira.bulk.tasks).toHaveLength(1)
    const persisted = (await site.steps.read(applyStepKey(ref.handoverId)))?.cursor as ApplyCursor
    expect(persisted.bulk).not.toBeNull()
    expect(persisted.bulk?.taskId).toBe(
      boundary === 'task checkpoint' ? null : site.jira.bulk.tasks[0]?.id,
    )
    site.steps.save = save
    await applyHandover(site, approver, ref)
    expect(site.jira.bulk.tasks).toHaveLength(1)
    if (boundary === 'task checkpoint') {
      expect((await applyHandover(site, approver, ref)).state).toBe('paused')
      site.clock.advance(unconfirmedWaitMs)
      await applied(ready)
      expect(site.jira.bulk.tasks).toHaveLength(1)
      expect(itemOf(site, 'work_item')).toMatchObject({
        status: 'failed',
        reason: 'BULK_UNCONFIRMED',
      })
    }
  },
)

test('a lost bulk response is reconciled from current assignees without submitting another task', async () => {
  const ready = await readyToApply()
  const { site, ref } = ready
  const assign = site.jira.assignWorkItems
  site.jira.assignWorkItems = async (...args) => {
    const taskId = await assign(...args)
    await site.jira.readBulkTask(taskId)
    throw new Error('lost response')
  }
  await expect(applyHandover(site, approver, ref)).rejects.toThrow('lost response')
  site.jira.assignWorkItems = assign
  await applied(ready)
  expect(site.jira.bulk.tasks).toHaveLength(1)
  expect(itemOf(site, 'work_item').status).toBe('applied')
})

test('E: an interrupted sample never adopts or deletes a filter someone else made', async () => {
  const site = await readySite()
  site.jira.state.filters.push({
    id: '999',
    name: 'Sample: team sprint filter',
    owner: siteAdmin.accountId,
    projectId: null,
  })
  const before = structuredClone(site.jira.state.filters)
  site.jira.failNext('createFilter', 'unavailable')
  await makeSlice(site)
  expect(site.sampleRecords.state.rows.find(({ seq }) => seq === 8)).toMatchObject({
    status: 'creating',
    refId: null,
    marker: expect.stringMatching(/^[0-9a-f]{12}$/) as string,
  })

  expect((await untilSettled(() => makeSlice(site))).at(-1)).toMatchObject({ state: 'done' })
  expect(site.sampleRecords.state.rows.map(({ refId }) => refId)).not.toContain('999')
  await expect(getSampleSummary(site)).resolves.toMatchObject({
    unresolved: [{ type: 'filter', count: 1, name: 'Sample: team sprint filter' }],
  })

  expect((await untilSettled(() => removeSlice(site))).at(-1)).toMatchObject({ state: 'done' })
  expect(site.jira.state.filters).toEqual(before)
  await expect(getSampleSummary(site)).resolves.toMatchObject({
    made: [],
    unresolved: [{ type: 'filter', count: 1 }],
  })
})

test('H: an applied item keeps its durable log and the next run writes that entry exactly once', async () => {
  const ready = await readyToApply()
  const { site, ref } = ready
  const project = itemOf(site, 'project_lead')
  site.actionLog.failNext('addOnce', 'unavailable')
  await applyHandover(site, approver, ref)
  expect(itemOf(site, 'project_lead').status).toBe('applied')
  expect(await site.items.pendingLogs(ref.handoverId)).toHaveLength(1)
  await applied(ready)
  expect(
    site.actionLog.state.entries.filter(
      ({ action, itemId }) => action === 'move' && itemId === project.id,
    ),
  ).toHaveLength(1)
  expect(await site.items.pendingLogs(ref.handoverId)).toEqual([])
})

test('losing an outbox acknowledgement replays the same event without duplicating its log', async () => {
  const ready = await readyToApply()
  const { site, ref } = ready
  const project = itemOf(site, 'project_lead')
  site.items.failNext('acknowledgeLog', 'unavailable')
  await applyHandover(site, approver, ref)
  expect(await site.items.pendingLogs(ref.handoverId)).toHaveLength(1)
  await applied(ready)
  expect(
    site.actionLog.state.entries.filter(
      ({ action, itemId }) => action === 'move' && itemId === project.id,
    ),
  ).toHaveLength(1)
})

const loseTheAnswer = ({ site }: ApplySite) => {
  const assign = site.jira.assignWorkItems
  site.jira.assignWorkItems = async (...args) => {
    await assign(...args)
    throw new Error('lost response')
  }
  return () => {
    site.jira.assignWorkItems = assign
  }
}

test('an unconfirmed change waits, is said to be unconfirmed, and a retry reads Jira before moving', async () => {
  const ready = await readyToApply()
  const { site, ref } = ready
  site.jira.bulk.runningPolls = 100
  const answerAgain = loseTheAnswer(ready)
  await expect(applyHandover(site, approver, ref)).rejects.toThrow('lost response')
  answerAgain()

  expect(await applyHandover(site, approver, ref)).toEqual({
    state: 'paused',
    until: new Date(site.clock.now() + unconfirmedPauseSeconds * 1000).toISOString(),
  })
  site.clock.advance(unconfirmedWaitMs)
  await applied(ready)
  const unconfirmed = itemsOf(site, 'work_item').filter(
    ({ reason }) => reason === 'BULK_UNCONFIRMED',
  )
  expect(unconfirmed.length).toBeGreaterThan(0)

  for (const { refId } of unconfirmed) {
    const item = site.jira.state.workItems.find(({ id }) => id === refId)
    if (item) item.assignee = ana
  }
  expect(await retryFailed(site, approver, ref)).toEqual({ retried: unconfirmed.length })
  await applied(ready)

  expect(site.jira.bulk.tasks).toHaveLength(1)
  expect(itemsOf(site, 'work_item').map(({ status }) => status)).toEqual(
    itemsOf(site, 'work_item').map(() => 'applied'),
  )
})

test('a change Jira turned down is not left waiting', async () => {
  const ready = await readyToApply()
  const { site } = ready
  site.jira.failNext('assignWorkItems', 'not-allowed')

  expect((await applied(ready)).at(-1)).toMatchObject({ state: 'done' })

  expect(site.jira.bulk.tasks).toHaveLength(0)
  expect(itemOf(site, 'work_item')).toMatchObject({ status: 'not_allowed', reason: 'NOT_ALLOWED' })
})

test('a task Jira no longer shows is settled from who the work items belong to now', async () => {
  const ready = await readyToApply()
  const { site, ref } = ready
  site.jira.bulk.runningPolls = 100
  await applyHandover(site, approver, ref)
  for (const { refId } of itemsOf(site, 'work_item')) {
    const item = site.jira.state.workItems.find(({ id }) => id === refId)
    if (item) item.assignee = ana
  }
  site.jira.failNext('readBulkTask', 'not-visible')

  await applied(ready)

  expect(site.jira.bulk.tasks).toHaveLength(1)
  expect(itemOf(site, 'work_item').status).toBe('applied')
})

test('a retry that stops half way can be finished and retried again', async () => {
  const ready = await readyToApply()
  const { site, ref } = ready
  site.jira.failNext('changeFilterOwner', 'refused')
  await applied(ready)
  expect(itemOf(site, 'filter').status).toBe('failed')
  site.items.failNext('retryFailed', 'unavailable')
  await expect(retryFailed(site, approver, ref)).rejects.toMatchObject({
    code: 'PRODUCT_UNAVAILABLE',
  })

  await applied(ready)
  expect(await retryFailed(site, approver, ref)).toEqual({ retried: 1 })
  await applied(ready)

  expect(itemOf(site, 'filter').status).toBe('applied')
})
