import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import type { AiItemsAnswer } from '../../src/features/ai/ai-update-items'
import type { ContinueAnswer } from '../../src/features/ai/ai-continue'
import type { AiStartAnswer } from '../../src/features/ai/ai-start'
import type { AiItems } from '../../src/features/ai/ai-items'
import type { PlannedItem } from '../../src/features/handover/list-items'
import type { RequestPanel } from '../../src/features/request/get-request-panel'
import type { SampleSummary } from '../../src/features/sample/sample-summary'
import type { Readiness } from '../../src/features/setup/check-readiness'
import type { Step } from '../../src/shared/step'
import { connection, site } from './forge-runtime'
import {
  admin,
  ai,
  aiActions,
  aiValue,
  approve,
  as,
  call,
  chooseDefault,
  drain,
  edit,
  items,
  openJourney,
  ownership,
  plan,
  prepare,
  preparer,
  rows,
  screen,
  slicesOf,
  start,
  successor,
  successors,
} from './journey'

let close: () => Promise<void>

beforeEach(async () => {
  vi.spyOn(console, 'info').mockImplementation(() => undefined)
  close = await openJourney()
})

afterEach(async () => {
  await close()
  vi.restoreAllMocks()
})

const pick = (all: PlannedItem[], kind: PlannedItem['itemType']): PlannedItem => {
  const item = all.find(({ itemType }) => itemType === kind)
  if (!item) throw new Error(`No ${kind} in plan`)
  return item
}

const ownerOf = (item: PlannedItem): string | null | undefined => {
  const { jira, confluence } = site()
  switch (item.itemType) {
    case 'project_lead':
      return jira.state.projects.find(({ id }) => id === item.refId)?.lead
    case 'component_lead':
      return jira.state.components.find(({ id }) => id === item.refId)?.lead
    case 'filter':
      return jira.state.filters.find(({ id }) => id === item.refId)?.owner
    case 'dashboard':
      return jira.state.dashboards.find(({ id }) => id === item.refId)?.owner
    case 'work_item':
      return jira.state.workItems.find(({ id }) => id === item.refId)?.assignee
    default:
      return confluence.state.pages.find(({ id }) => id === item.refId)?.owner
  }
}

const assertApplied = async (handoverId: string, by = admin): Promise<void> => {
  const all = await items(handoverId)
  const moved = all.filter(({ status }) => status === 'applied')
  expect(moved.length).toBeGreaterThan(0)
  const log = await rows("SELECT * FROM action_log WHERE handover_id = ? AND action = 'move'", [
    handoverId,
  ])
  for (const item of moved) {
    expect(item.included).toBe(true)
    expect(ownerOf(item), item.title).toBe(item.successor)
    expect(log).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          item_id: item.id,
          actor_account_id: by,
          via: 'screen',
          result: 'applied',
          to_account_id: item.successor,
        }),
      ]),
    )
  }
  const excludedIds = all.filter(({ included }) => !included).map(({ id }) => id)
  expect(log.filter((row) => excludedIds.includes(String(row['item_id'])))).toEqual([])
  const [stored] = await rows('SELECT * FROM handover WHERE id = ?', [handoverId])
  expect(stored).toMatchObject({ status: 'done', open_leaver_account_id: null })
  expect(stored?.['closed_at']).not.toBeNull()
}

const ready = async (): Promise<string> => {
  const { handoverId } = await start()
  await prepare(handoverId)
  await chooseDefault(handoverId)
  return handoverId
}

const submitAndApprove = async (handoverId: string): Promise<void> => {
  await call('submitPlan', { handoverId })
  await approve(handoverId)
}

describe('one site and real TiDB, through Forge entry functions', () => {
  test('the judge follows the published instructions through sample removal', async () => {
    const readiness = await call<Readiness>('getReadiness')
    expect(readiness.database.state).toBe('ready')
    const { spaces } = await call<{ spaces: { id: string }[] }>('getPageSpaces')
    const spaceId = spaces[0]?.id
    expect(spaceId).toBeDefined()
    await call('choosePageSpace', { spaceId })
    const beforeSample = structuredClone(ownership())
    await drain('makeSample')
    const sample = await rows("SELECT * FROM sample_record WHERE status = 'created'")
    expect(sample).toHaveLength(12)
    expect(sample.filter((row) => row['object_type'] === 'work_item')).toHaveLength(6)
    const before = structuredClone(ownership())
    const { handoverId } = await start()
    await prepare(handoverId)
    const scanned = await plan(handoverId)
    expect(scanned.scan).toMatchObject({ finished: true, searched: 12, notSearched: [] })
    expect(scanned.suggest.finished).toBe(true)
    const all = await items(handoverId)
    const sampleRefs = new Set(
      sample.map((row) => `${String(row['object_type'])}:${String(row['ref_id'])}`),
    )
    const isSample = (item: PlannedItem) =>
      sampleRefs.has(`${item.itemType}:${item.refId}`) ||
      (item.itemType === 'component_lead' && sampleRefs.has(`component:${item.refId}`))
    const excluded = all.filter((item) => !isSample(item))
    expect(excluded.length).toBeGreaterThan(0)
    const excludedOwners = excluded.map((item) => [item.id, ownerOf(item)])
    expect(await call('includeSampleOnly', { handoverId })).toEqual({
      included: all.length - excluded.length,
      excluded: excluded.length,
      changed: excluded.length,
    })
    expect(
      (await items(handoverId)).filter(({ included }) => !included).map(({ id }) => id),
    ).toEqual(excluded.map(({ id }) => id))
    await chooseDefault(handoverId)
    const work = pick(all.filter(isSample), 'work_item')
    await edit(handoverId, work.id, 'note', 'Give the runbook to Sam with this work item.')
    const request = site().jira.state.workItems.find(({ summary }) =>
      summary.startsWith('Offboarding:'),
    )
    expect(request).toBeDefined()
    const requestKey = request?.key ?? ''
    expect(await call<RequestPanel>('getRequestPanel', { requestKey })).toMatchObject({
      handover: null,
    })
    expect(await start(admin, requestKey)).toMatchObject({ handoverId, created: false, requestKey })
    expect(ownership()).toEqual(before)
    await call('submitPlan', { handoverId })
    expect(await screen('applyHandover', { handoverId })).toMatchObject({ ok: false })
    await drain('checkPlan', { handoverId })
    expect(ownership()).toEqual(before)
    const checked = await plan(handoverId)
    await call('approvePlan', { handoverId, mark: checked.review.mark })
    await drain('writeHandoverPage', { handoverId })
    expect((await plan(handoverId)).page.written).toBe(true)
    await drain('applyHandover', { handoverId })
    await drain('writeHandoverPage', { handoverId })
    await assertApplied(handoverId)
    expect(excluded.map((item) => [item.id, ownerOf(item)])).toEqual(excludedOwners)
    const finished = await plan(handoverId)
    expect(finished.handover.status).toBe('done')
    const page = site().confluence.state.pages.find(({ path }) =>
      finished.page.url?.endsWith(path ?? 'missing'),
    )
    expect(page?.body).toContain('Give the runbook to Sam')
    expect(page?.body).toContain(successor)
    expect(page?.body).toContain('Still needs a human')
    expect(await call<RequestPanel>('getRequestPanel', { requestKey })).toMatchObject({
      handover: { id: handoverId, status: 'done', pageUrl: finished.page.url, note: 'added' },
    })
    const comments = site().jsm.state.comments[requestKey]
    expect(comments).toHaveLength(1)
    expect(comments?.[0]?.public).toBe(false)
    expect(comments?.[0]?.body).toContain(finished.page.url)
    const changed = await rows(
      'SELECT action, actor_account_id, via FROM action_log WHERE handover_id = ?',
      [handoverId],
    )
    for (const action of [
      'start',
      'exclude',
      'default',
      'note',
      'submit',
      'check',
      'approve',
      'move',
      'request_note',
    ]) {
      expect(changed).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ action, actor_account_id: admin, via: 'screen' }),
        ]),
      )
    }
    await drain('removeSample')
    expect(await call<SampleSummary>('getSample')).toMatchObject({
      finished: true,
      kept: 2,
      refused: [{ type: 'dashboard', count: 1, name: 'Sample: team dashboard' }],
    })
    expect(site().jira.state.workItems.map(({ id }) => id)).toEqual(
      beforeSample.workItems.map(({ id }) => id),
    )
    expect(site().jira.state.components.map(({ id }) => id)).toEqual(
      beforeSample.components.map(({ id }) => id),
    )
    expect(site().jira.state.filters.map(({ id }) => id)).toEqual(
      beforeSample.filters.map(({ id }) => id),
    )
    expect(await rows("SELECT status FROM sample_record WHERE object_type = 'page'")).toEqual([
      { status: 'kept' },
      { status: 'kept' },
    ])
    expect(await rows("SELECT * FROM sample_record WHERE status = 'removed'")).toHaveLength(9)
  })

  test('a non-admin prepares, is sent back, resubmits and has an admin approve and apply', async () => {
    site().jira.state.filters.push({
      id: '19999',
      name: 'Admin private filter',
      owner: admin,
      projectId: '10000',
      private: true,
    })
    as(preparer)
    const before = structuredClone(ownership())
    expect(await screen('startHandover', { leaverAccountId: preparer })).toEqual({
      ok: false,
      code: 'OWN_HANDOVER',
    })
    const { handoverId } = await start()
    await prepare(handoverId)
    await chooseDefault(handoverId)
    const work = pick(await items(handoverId), 'work_item')
    await edit(handoverId, work.id, 'note', 'First review')
    await call('submitPlan', { handoverId })
    expect(await screen('checkPlan', { handoverId })).toEqual({ ok: false, code: 'NOT_ALLOWED' })
    expect(await screen('approvePlan', { handoverId, mark: '0' })).toEqual({
      ok: false,
      code: 'NOT_ALLOWED',
    })
    expect(await screen('applyHandover', { handoverId })).toEqual({
      ok: false,
      code: 'NOT_ALLOWED',
    })
    expect(
      await screen('editItem', { handoverId, itemId: work.id, field: 'note', value: 'locked' }),
    ).toEqual({ ok: false, code: 'LOCKED' })
    as(admin)
    await call('sendBack', { handoverId, note: 'Add the runbook link.' })
    as(preparer)
    expect((await plan(handoverId)).sentBack).toEqual({ by: admin, note: 'Add the runbook link.' })
    await edit(handoverId, work.id, 'note', 'Runbook: https://example.atlassian.net/wiki/runbook')
    await call('submitPlan', { handoverId })
    expect((await plan(handoverId)).sentBack).toBeNull()
    expect(ownership()).toEqual(before)
    as(admin)
    await drain('checkPlan', { handoverId })
    const privateFilter = (await items(handoverId)).find(({ refId }) => refId === '19999')
    expect(privateFilter).toMatchObject({ state: 'choose' })
    as(preparer)
    expect((await plan(handoverId)).hidden).toBe(1)
    expect((await items(handoverId)).some(({ refId }) => refId === '19999')).toBe(false)
    as(admin)
    await edit(handoverId, privateFilter?.id ?? '', 'successor', successor)
    await approve(handoverId)
    await drain('applyHandover', { handoverId })
    await assertApplied(handoverId)
    const log = await rows('SELECT * FROM action_log WHERE handover_id = ?', [handoverId])
    expect(log).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          action: 'send_back',
          actor_account_id: admin,
          via: 'screen',
          detail: 'Add the runbook link.',
        }),
        expect.objectContaining({ action: 'submit', actor_account_id: preparer, via: 'screen' }),
        expect.objectContaining({ action: 'approve', actor_account_id: admin, via: 'screen' }),
      ]),
    )
  })

  test('the assistant is read-only with the switch off, then prepares Jira work with reasons and cannot approve or apply', async () => {
    const before = structuredClone(ownership())
    as(preparer)
    const writes = {
      'handover-start': { leaver: 'ines@example.com', reason: 'Prepare the departure.' },
      'handover-continue': { handover: 'HO-1' },
      'handover-update-items': {
        handover: 'HO-1',
        items: 'work',
        note: 'note',
        reason: 'Explain this item.',
      },
      'handover-submit': { handover: 'HO-1', reason: 'Ready for review.' },
    } as const
    for (const name of Object.keys(writes) as (keyof typeof writes)[]) {
      expect(await ai(name, writes[name])).toMatchObject({ ok: false, code: 'AI_WRITES_OFF' })
    }
    expect(await aiValue('handover-list-open')).toMatchObject({ aiMayChange: false })
    expect(await aiValue('handover-summary', { person: 'ines@example.com' })).toMatchObject({
      aiMayChange: false,
      handover: null,
    })
    expect(await rows('SELECT * FROM handover')).toEqual([])
    expect(await rows('SELECT * FROM action_log')).toEqual([])
    as(admin)
    await call('chooseAiWrites', { allowed: 'true' })
    as(preparer)
    const started = await aiValue<AiStartAnswer>('handover-start', writes['handover-start'])
    expect(started).toMatchObject({ started: true, found: 'one', handover: 'HO-1' })
    for (let attempt = 0; attempt < 30; attempt += 1) {
      const progress = await aiValue<ContinueAnswer>('handover-continue', { handover: 'HO-1' })
      if (progress.ready) break
      expect(attempt).toBeLessThan(29)
    }
    const listed = await call<{ handovers: { id: string }[] }>('listHandovers')
    const handoverId = listed.handovers[0]?.id ?? ''
    expect((await plan(handoverId)).suggest.finished).toBe(true)
    const assistantItems = await aiValue<AiItems>('handover-items', { handover: 'HO-1' })
    expect(assistantItems.aiMayChange).toBe(true)
    expect(assistantItems.items.some(({ kind }) => kind === 'work_item')).toBe(true)
    const all = await items(handoverId)
    const work = pick(all, 'work_item')
    expect(await aiValue('handover-find-person', { person: 'sam@example.com' })).toMatchObject({
      found: 'one',
      person: { email: 'sam@example.com' },
    })
    expect(
      await aiValue<AiItemsAnswer>('handover-update-items', {
        handover: 'HO-1',
        items: work.title,
        successor: 'sam@example.com',
        note: 'Sam will take the work item.',
        reason: 'Sam maintains this service.',
      }),
    ).toMatchObject({ changed: true, items: [work.title], refused: [] })
    expect((await items(handoverId)).find(({ id }) => id === work.id)).toMatchObject({
      successor,
      note: 'Sam will take the work item.',
      chosenBy: 'person',
    })
    const rest = all.filter(({ id }) => id !== work.id)
    expect(
      await aiValue('handover-update-items', {
        handover: 'HO-1',
        items: rest.map(({ title }) => title).join('\n'),
        include: false,
        reason: 'Only this work item is in this departure.',
      }),
    ).toMatchObject({ changed: true })
    expect(await aiValue('handover-submit', writes['handover-submit'])).toMatchObject({
      submitted: true,
    })
    expect((await plan(handoverId)).handover.status).toBe('waiting')
    for (const [name, payload] of Object.entries(writes)) {
      if (name === 'handover-start') continue
      expect(await ai(name as keyof typeof writes, payload)).toMatchObject({
        ok: false,
        code: 'LOCKED',
      })
    }
    expect(Object.keys(aiActions).sort()).toEqual([
      'handover-continue',
      'handover-find-person',
      'handover-items',
      'handover-list-open',
      'handover-my-inheritance',
      'handover-start',
      'handover-submit',
      'handover-summary',
      'handover-update-items',
    ])
    expect(ownership()).toEqual(before)
    const logs = await rows('SELECT * FROM action_log WHERE handover_id = ?', [handoverId])
    expect(logs.length).toBeGreaterThan(4)
    for (const log of logs) {
      expect(log).toMatchObject({
        via: 'ai',
        actor_account_id: preparer,
      })
      expect(typeof log['detail']).toBe('string')
      expect(log['detail']).not.toBe('')
    }
    expect(logs.some((log) => log['action'] === 'approve' || log['action'] === 'move')).toBe(false)
    as(admin)
    expect(await ai('handover-continue', { handover: 'HO-1', action: 'approve' })).toMatchObject({
      ok: false,
      code: 'LOCKED',
    })
    await approve(handoverId)
    expect((await plan(handoverId)).review.throughAi.count).toBe(logs.length)
    await drain('applyHandover', { handoverId })
    await assertApplied(handoverId)
    as(successor)
    expect(JSON.stringify(await aiValue('handover-my-inheritance'))).toContain(work.title)
  })

  test('a rate limit and a lease left by a closed tab resume the same scan without duplicates', async () => {
    const { handoverId } = await start()
    const before = structuredClone(ownership())
    site().jira.failNext('listProjects', 'rate-limited')
    const paused = await call<Step>('scanHandover', { handoverId })
    expect(paused).toMatchObject({
      state: 'paused',
      until: new Date(site().clock.now() + 30_000).toISOString(),
    })
    site().clock.advance(30_000)
    await connection().execute(
      "UPDATE step_state SET lease_owner = 'closed-tab', lease_until = ? WHERE handover_id = ? AND phase = 'scan'",
      [new Date(site().clock.now() + 60_000), handoverId],
    )
    expect(await call('scanHandover', { handoverId })).toEqual({ state: 'busy' })
    expect(ownership()).toEqual(before)
    site().clock.advance(60_001)
    site().clock.tickMs = 2000
    await prepare(handoverId)
    expect((await plan(handoverId)).scan.finished).toBe(true)
    expect(
      await rows(
        'SELECT item_type, ref_id, COUNT(*) AS copies FROM item WHERE handover_id = ? GROUP BY item_type, ref_id HAVING COUNT(*) > 1',
        [handoverId],
      ),
    ).toEqual([])
    expect(
      await rows('SELECT * FROM step_state WHERE handover_id = ? AND lease_owner IS NOT NULL', [
        handoverId,
      ]),
    ).toEqual([])
    expect(ownership()).toEqual(before)
    await chooseDefault(handoverId)
    await submitAndApprove(handoverId)
    await drain('applyHandover', { handoverId })
    await assertApplied(handoverId)
  })

  test('a lost answer after a successful owner write and internal note resumes without duplicate effects', async () => {
    const requestKey = 'ITH-5'
    const { handoverId } = await start(admin, requestKey)
    await call('choosePageSpace', { spaceId: site().confluence.state.spaces[0]?.id })
    await prepare(handoverId)
    await chooseDefault(handoverId)
    await submitAndApprove(handoverId)
    const filter = pick(await items(handoverId), 'filter')
    const original = site().jira.changeFilterOwner
    site().jira.changeFilterOwner = async (...args) => {
      await original(...args)
      site().jira.changeFilterOwner = original
      throw new Error('Connection closed after the accepted owner write')
    }
    await expect(drain('applyHandover', { handoverId })).rejects.toThrow('Connection closed')
    expect(ownerOf(filter)).toBe(successor)
    await drain('applyHandover', { handoverId })
    await assertApplied(handoverId)
    const originalNote = site().jsm.addInternalComment
    site().jsm.addInternalComment = async (...args) => {
      await originalNote(...args)
      site().jsm.addInternalComment = originalNote
      throw new Error('Connection closed after the accepted internal note')
    }
    await expect(drain('writeHandoverPage', { handoverId })).rejects.toThrow('Connection closed')
    await drain('writeHandoverPage', { handoverId })
    await drain('writeHandoverPage', { handoverId })
    expect(
      site().jsm.state.comments[requestKey]?.filter(({ body }) =>
        body.includes(site().confluence.state.pages.at(-1)?.path ?? 'missing'),
      ),
    ).toHaveLength(1)
    expect(
      await rows(
        "SELECT * FROM action_log WHERE handover_id = ? AND item_id = ? AND action = 'move' AND result = 'applied'",
        [handoverId, filter.id],
      ),
    ).toHaveLength(1)
    expect(await call<RequestPanel>('getRequestPanel', { requestKey })).toMatchObject({
      handover: { status: 'done', note: 'added' },
    })
    const firstUrl = (await plan(handoverId)).page.url
    site().confluence.state.pages = site().confluence.state.pages.filter(
      ({ path }) => !firstUrl?.endsWith(path ?? 'missing'),
    )
    site().jsm.addInternalComment = async (...args) => {
      await originalNote(...args)
      site().jsm.addInternalComment = originalNote
      throw new Error('Connection closed after the replacement page note')
    }
    await expect(drain('writeHandoverPage', { handoverId })).rejects.toThrow(
      'replacement page note',
    )
    await drain('writeHandoverPage', { handoverId })
    await drain('writeHandoverPage', { handoverId })
    const secondUrl = (await plan(handoverId)).page.url
    expect(secondUrl).not.toBe(firstUrl)
    expect(
      site().jsm.state.comments[requestKey]?.filter(({ body }) =>
        body.includes(secondUrl ?? 'missing'),
      ),
    ).toHaveLength(1)
    expect(
      await rows(
        "SELECT * FROM action_log WHERE handover_id = ? AND action = 'request_note' AND result = 'ok'",
        [handoverId],
      ),
    ).toHaveLength(2)
  })

  test('an owner changed after approval is kept and a successor losing access fails only their work items', async () => {
    const handoverId = await ready()
    const all = await items(handoverId)
    const filter = pick(all, 'filter')
    await submitAndApprove(handoverId)
    const liveFilter = site().jira.state.filters.find(({ id }) => id === filter.refId)
    if (!liveFilter) throw new Error('Missing filter')
    liveFilter.owner = preparer
    site()
      .jira.state.projects.find(({ key }) => key === 'PAY')
      ?.unassignable.push(successor)
    await drain('applyHandover', { handoverId })
    expect(ownerOf(filter)).toBe(preparer)
    const after = await items(handoverId)
    expect(after.find(({ id }) => id === filter.id)).toMatchObject({ status: 'changed' })
    const work = after.filter(({ itemType }) => itemType === 'work_item')
    expect(work.length).toBeGreaterThan(0)
    for (const item of work) {
      expect(item).toMatchObject({ status: 'failed', reason: 'not_assignable' })
      expect(ownerOf(item)).toBe(admin)
    }
    expect(
      await rows(
        "SELECT * FROM action_log WHERE handover_id = ? AND action = 'move' AND result = 'changed'",
        [handoverId],
      ),
    ).toEqual([
      expect.objectContaining({
        item_id: filter.id,
        from_account_id: preparer,
        actor_account_id: admin,
        via: 'screen',
      }),
    ])
    site()
      .jira.state.projects.find(({ key }) => key === 'PAY')
      ?.unassignable.splice(0)
    expect(await call('retryFailed', { handoverId })).toEqual({ retried: work.length })
    await drain('applyHandover', { handoverId })
    await assertApplied(handoverId)
    expect(ownerOf(filter)).toBe(preparer)
  })

  test('Confluence not installed is named as not searched and does not stop Jira from finishing', async () => {
    for (const operation of [
      'listSpaces',
      'findContentOwnedBy',
      'listSpaceOwners',
      'listSpacesBlockingApps',
    ] as const) {
      site().confluence.failNext(operation, 'not-connected')
    }
    expect(await call<Readiness>('getReadiness')).toMatchObject({
      confluence: { state: 'attention', reason: 'NOT_CONNECTED' },
    })
    const handoverId = await ready()
    const scanned = await plan(handoverId)
    expect(scanned.scan.notSearched).toHaveLength(3)
    expect(scanned.scan.notSearched.every(({ reason }) => reason === 'PRODUCT_NOT_CONNECTED')).toBe(
      true,
    )
    for (const operation of [
      'findContentOwnedBy',
      'listSpaceOwners',
      'listSpacesBlockingApps',
    ] as const) {
      site().confluence.failNext(operation, 'not-connected')
    }
    await submitAndApprove(handoverId)
    expect((await plan(handoverId)).preview.notSearched).toHaveLength(3)
    await drain('applyHandover', { handoverId })
    await assertApplied(handoverId)
    expect((await plan(handoverId)).page.written).toBe(false)
  })

  test.each(['unavailable', 'none', 'found'] as const)(
    'Teamwork Graph %s still completes the handover with explainable suggestions',
    async (team) => {
      site().graph.state.teams = team === 'found' ? { engineering: [admin, successor] } : {}
      if (team === 'unavailable') site().graph.failNext('listTeamsOf', 'unavailable')
      const { handoverId } = await start()
      await prepare(handoverId)
      expect((await plan(handoverId)).suggest.team).toBe(team)
      const suggestions = (await items(handoverId)).flatMap(({ suggestions }) => suggestions)
      expect(suggestions.length).toBeGreaterThan(0)
      expect(JSON.stringify(suggestions).includes('same_team')).toBe(team === 'found')
      expect(
        await rows('SELECT * FROM suggestion WHERE handover_id = ?', [handoverId]),
      ).toHaveLength(suggestions.length)
      await chooseDefault(handoverId)
      await submitAndApprove(handoverId)
      await drain('applyHandover', { handoverId })
      await assertApplied(handoverId)
    },
  )

  test('a plan with more than a hundred successors shows every one in the review and on the page, written over several slices', async () => {
    const people = Array.from(
      { length: 120 },
      (_, index) => `712020:bbbbbbbb-0000-4000-8000-${String(index).padStart(12, '0')}`,
    )
    const [example] = site().jira.state.workItems
    if (!example) throw new Error('No work item to copy')
    for (const [index, accountId] of people.entries()) {
      site().jira.state.users.push({
        accountId,
        displayName: `Successor ${index}`,
        email: null,
        active: true,
        accountType: 'atlassian',
      })
      site().jira.state.workItems.push({
        ...structuredClone(example),
        id: String(50_000 + index),
        key: `PAY-${50_000 + index}`,
        assignee: admin,
        open: true,
      })
    }
    const { spaces } = await call<{ spaces: { id: string }[] }>('getPageSpaces')
    await call('choosePageSpace', { spaceId: spaces[0]?.id })
    const handoverId = await ready()
    const added = (await items(handoverId)).filter(
      ({ itemType, refId }) => itemType === 'work_item' && Number(refId) >= 50_000,
    )
    expect(added).toHaveLength(people.length)
    for (const [index, item] of added.entries()) {
      await edit(handoverId, item.id, 'successor', people[index] ?? '')
    }

    const shown = await successors(handoverId)
    expect(shown.map(({ accountId }) => accountId).sort()).toEqual([successor, ...people].sort())
    expect((await plan(handoverId)).review.successorTotal).toBe(people.length + 1)

    await submitAndApprove(handoverId)
    site().clock.tickMs = 4_000
    const slices = await slicesOf('writeHandoverPage', { handoverId })
    expect(slices).toBeGreaterThan(1)
    const pageBody = () =>
      site().confluence.state.pages.find(({ title }) => title.startsWith('Handover HO-'))?.body ??
      ''
    const headings = () =>
      [...pageBody().matchAll(/<h3>For <ac:link><ri:user ri:account-id="([^"]+)"/g)].map(
        ([, accountId]) => accountId,
      )
    expect(headings().sort()).toEqual([successor, ...people].sort())
    site().clock.tickMs = 0
    await drain('applyHandover', { handoverId })
    await drain('writeHandoverPage', { handoverId })
    await assertApplied(handoverId)
    expect(headings().sort()).toEqual([successor, ...people].sort())
    expect(pageBody().match(/· moved/g)?.length).toBe(
      (await items(handoverId)).filter(({ status }) => status === 'applied').length,
    )
  })

  test('cancel changes no ownership, a partial failure retries, and the same leaver gets a second handover', async () => {
    const before = structuredClone(ownership())
    const cancelled = await ready()
    await call('cancelHandover', { handoverId: cancelled })
    expect((await plan(cancelled)).handover.status).toBe('cancelled')
    expect(ownership()).toEqual(before)
    expect(
      await rows("SELECT * FROM action_log WHERE handover_id = ? AND action = 'move'", [cancelled]),
    ).toEqual([])
    const handoverId = await ready()
    expect(handoverId).not.toBe(cancelled)
    await submitAndApprove(handoverId)
    site().jira.failNext('changeDashboardOwner', 'refused')
    await drain('applyHandover', { handoverId })
    const partial = await items(handoverId)
    const dashboard = pick(partial, 'dashboard')
    expect(dashboard).toMatchObject({ status: 'failed', reason: 'REFUSED' })
    expect(ownerOf(dashboard)).toBe(admin)
    expect(partial.some(({ status }) => status === 'applied')).toBe(true)
    expect(await call('retryFailed', { handoverId })).toEqual({ retried: 1 })
    await drain('applyHandover', { handoverId })
    await assertApplied(handoverId)
    const next = await start()
    expect(next).toMatchObject({ created: true, number: 3 })
    await prepare(next.handoverId)
    expect((await items(next.handoverId)).filter(({ mode }) => mode === 'auto')).toEqual([])
    expect(
      await rows(
        "SELECT * FROM handover WHERE status IN ('done', 'cancelled') AND open_leaver_account_id IS NOT NULL",
      ),
    ).toEqual([])
    const log = await rows(
      "SELECT * FROM action_log WHERE handover_id = ? AND item_id = ? AND action = 'move' ORDER BY created_at",
      [handoverId, dashboard.id],
    )
    expect(log.map((row) => String(row['result']))).toEqual(['failed', 'applied'])
    for (const row of log)
      expect(row).toMatchObject({
        actor_account_id: admin,
        via: 'screen',
        to_account_id: successor,
      })
  })
})
