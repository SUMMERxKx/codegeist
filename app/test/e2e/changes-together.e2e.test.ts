import { MigrationRunner } from '@forge/sql/out/migration'
import type { SqlClient } from '@forge/sql/out/sql'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { migrate } from '../../src/entry/jobs'
import { unconfirmedWaitMs } from '../../src/features/apply/move-work-items'
import type { ItemsAnswer, PlannedItem } from '../../src/features/handover/list-items'
import type { SampleOnlyAnswer } from '../../src/features/review/include-sample-only'
import { planSample } from '../../src/features/sample/plan-sample'
import type { SamplePorts } from '../../src/features/sample/sample-ports'
import { sampleObjects, type SampleObject } from '../../src/features/sample/sample-objects'
import type { SampleSummary } from '../../src/features/sample/sample-summary'
import type { Product } from '../../src/platform/db/items-port'
import { migrations } from '../../src/platform/db/migrations'
import { planWaitMs } from '../../src/platform/steps/hold-plan'
import { leaseMs } from '../../src/platform/steps/run-slice'
import type { Step } from '../../src/shared/step'
import { forgeSqlClient } from '../platform/db/tidb'
import { connection, runtime, site } from './forge-runtime'
import {
  admin,
  ai,
  aiValue,
  approve,
  as,
  call,
  chooseDefault,
  drain,
  edit,
  items,
  openJourney,
  openSite,
  ownership,
  plan,
  prepare,
  preparer,
  rows,
  screen,
  start,
  successor,
} from './journey'

let close: () => Promise<void>

beforeEach(() => {
  vi.spyOn(console, 'info').mockImplementation(() => undefined)
})

afterEach(async () => {
  await close()
  vi.restoreAllMocks()
})

const asSecondAdmin = () => {
  as(preparer)
  site().jira.state.globalPermissions = ['ADMINISTER']
}

const only = (all: PlannedItem[], kind: PlannedItem['itemType']): PlannedItem => {
  const item = all.find(({ itemType }) => itemType === kind)
  if (!item) throw new Error(`No ${kind} in the plan`)
  return item
}

const ready = async (): Promise<string> => {
  const { handoverId } = await start()
  await prepare(handoverId)
  await chooseDefault(handoverId)
  return handoverId
}

const listed = (handoverId: string, product: Product = 'jira') =>
  call<ItemsAnswer>('listItems', { handoverId, product })

const movesOf = (handoverId: string, itemId: string) =>
  rows(
    "SELECT result FROM action_log WHERE handover_id = ? AND item_id = ? AND action = 'move' ORDER BY created_at, id",
    [handoverId, itemId],
  )

const gate = () => {
  let open!: () => void
  const opened = new Promise<void>((resolve) => {
    open = resolve
  })
  return { opened, open }
}

describe('where the access checks and the safe writes meet, on real TiDB', () => {
  beforeEach(async () => {
    close = await openJourney()
  })

  test('an item hidden from the approver after submission keeps its title hidden through approval and after the move', async () => {
    const handoverId = await ready()
    const dashboard = only(await items(handoverId), 'dashboard')
    await call('submitPlan', { handoverId })
    const stored = site().jira.state.dashboards.find(({ id }) => id === dashboard.refId)
    if (!stored) throw new Error('No dashboard on the site')
    stored.private = true

    asSecondAdmin()
    const namesNothingHidden = async (hidden: PlannedItem[]) => {
      const page = await listed(handoverId)
      for (const { title } of hidden) expect(JSON.stringify(page)).not.toContain(title)
      expect(page.hidden).toBe(hidden.length)
      const { products } = await plan(handoverId)
      expect(products.find(({ product }) => product === 'jira')?.total).toBe(
        page.items.length + hidden.length,
      )
    }
    await namesNothingHidden([dashboard])
    await approve(handoverId)
    await namesNothingHidden([dashboard])
    await drain('applyHandover', { handoverId })
    await namesNothingHidden([dashboard])
    expect((await plan(handoverId)).handover.status).toBe('done')
    expect(await rows('SELECT status FROM item WHERE id = ?', [dashboard.id])).toEqual([
      { status: 'not_visible' },
    ])
    expect(stored.owner).toBe(admin)

    const work = only(await items(handoverId), 'work_item')
    expect(work.status).toBe('applied')
    const moved = site().jira.state.workItems.find(({ id }) => id === work.refId)
    if (moved) moved.hidden = true
    await namesNothingHidden([dashboard, work])
    as(successor)
    const mine = JSON.stringify(await aiValue('handover-my-inheritance'))
    expect(mine).not.toContain(dashboard.title)
    expect(mine).not.toContain(work.title)
  })

  test('a product outage in the live check fails the list, and leaves the plan ready to approve', async () => {
    const handoverId = await ready()
    await call('submitPlan', { handoverId })
    await drain('checkPlan', { handoverId })
    const { review } = await plan(handoverId)
    site().jira.failNext('readable', 'unavailable')
    expect(await screen('listItems', { handoverId, product: 'jira' })).toEqual({
      ok: false,
      code: 'PRODUCT_UNAVAILABLE',
    })
    expect((await listed(handoverId)).hidden).toBe(0)
    expect(await call('approvePlan', { handoverId, mark: review.mark })).toEqual({ approved: true })
  })

  test('a plan held by a closed tab is still readable, refuses changes in plain words, and frees itself', async () => {
    const handoverId = await ready()
    const filter = only(await items(handoverId), 'filter')
    await call('submitPlan', { handoverId })
    await drain('checkPlan', { handoverId })
    const before = await plan(handoverId)
    // The tab closed half way through a change: the hold is kept and the revision is odd.
    await connection().execute(
      "UPDATE step_state SET lease_owner = 'closed-tab', lease_until = ?, processed = processed + 1 WHERE handover_id = ? AND phase = 'plan'",
      [new Date(site().clock.now() + leaseMs), handoverId],
    )

    const during = await plan(handoverId)
    expect(during.handover.status).toBe('waiting')
    expect((await listed(handoverId)).items.length).toBeGreaterThan(0)
    const asked = site().clock.now()
    expect(await screen('sendBack', { handoverId, note: 'One more change' })).toEqual({
      ok: false,
      code: 'CONFLICT',
    })
    expect(site().clock.now() - asked).toBeGreaterThanOrEqual(planWaitMs)
    expect(await call<Step>('checkPlan', { handoverId })).toEqual({ state: 'busy' })
    expect((await plan(handoverId)).handover.status).toBe('waiting')

    site().clock.advance(leaseMs)
    for (const mark of [before.review.mark, during.review.mark]) {
      expect(await screen('approvePlan', { handoverId, mark })).toEqual({
        ok: false,
        code: 'CONFLICT',
      })
    }
    const after = await plan(handoverId)
    expect(after.handover.status).toBe('waiting')
    await approve(handoverId)
    await drain('applyHandover', { handoverId })
    expect((await movesOf(handoverId, filter.id)).map(({ result }) => result as string)).toEqual([
      'applied',
    ])
  })

  test('an approver working while a preparer’s edit is slow approves only a plan that holds the edit', async () => {
    as(preparer)
    const { handoverId } = await start()
    await prepare(handoverId)
    await chooseDefault(handoverId)
    const item = (await items(handoverId)).find(({ takesSuccessor }) => takesSuccessor)
    if (!item) throw new Error('Nothing to move')
    const asking = gate()
    const answer = gate()
    const getUser = site().jira.getUser
    site().jira.getUser = async (accountId) => {
      if (accountId === preparer) {
        asking.open()
        await answer.opened
      }
      return getUser(accountId)
    }
    const saving = edit(handoverId, item.id, 'successor', preparer)
    await asking.opened
    site().jira.getUser = getUser

    asSecondAdmin()
    expect(await screen('submitPlan', { handoverId })).toEqual({ ok: false, code: 'CONFLICT' })
    const submitting = screen('submitPlan', { handoverId })
    answer.open()
    expect(await saving).toMatchObject({ saved: true })
    expect(await submitting).toEqual({ ok: true, value: { submitted: true } })

    await drain('checkPlan', { handoverId })
    const reviewed = await plan(handoverId)
    const shown = (await items(handoverId)).find(({ id }) => id === item.id)
    expect(shown?.successor).toBe(preparer)
    as(preparer)
    expect(
      await screen('editItem', { handoverId, itemId: item.id, field: 'included', value: 'false' }),
    ).toMatchObject({ ok: false })
    asSecondAdmin()
    expect(await call('approvePlan', { handoverId, mark: reviewed.review.mark })).toEqual({
      approved: true,
    })
    await drain('applyHandover', { handoverId })
    const moved = await rows(
      "SELECT to_account_id FROM action_log WHERE handover_id = ? AND item_id = ? AND action = 'move'",
      [handoverId, item.id],
    )
    expect(moved).toEqual([{ to_account_id: preparer }])
  })

  test('including only the sample on a plan of hundreds of rows stays within one screen call', async () => {
    await call('choosePageSpace', { spaceId: site().confluence.state.spaces[0]?.id })
    await drain('makeSample')
    const { handoverId } = await start()
    await prepare(handoverId)
    const others = Array.from({ length: 600 }, (_, index) => [
      handoverId,
      'work_item',
      'jira',
      `other-${index}`,
      `Unrelated ${index}`,
      'auto',
      'admin',
    ])
    await connection().query(
      'INSERT INTO item (handover_id, item_type, product, ref_id, title, mode, found_as) VALUES ?',
      [others],
    )
    const sql = vi.spyOn(connection(), 'execute')
    const answer = await call<SampleOnlyAnswer>('includeSampleOnly', { handoverId })
    const statements = sql.mock.calls.length
    sql.mockRestore()

    expect(answer.changed).toBeGreaterThanOrEqual(others.length)
    expect(statements).toBeLessThan(60)
    expect(
      await rows('SELECT COUNT(*) AS n FROM item WHERE handover_id = ? AND included = 1', [
        handoverId,
      ]),
    ).toEqual([{ n: String(answer.included) }])
    expect(
      await rows(
        "SELECT COUNT(DISTINCT item_id) AS n, COUNT(*) AS entries FROM action_log WHERE handover_id = ? AND action = 'exclude' AND actor_account_id = ? AND via = 'screen'",
        [handoverId, admin],
      ),
    ).toEqual([{ n: String(answer.changed), entries: String(answer.changed) }])
  })

  test('a lost bulk answer waits, is reported as not confirmed, and Retry moves the work once', async () => {
    const handoverId = await ready()
    const work = (await items(handoverId)).filter(({ itemType }) => itemType === 'work_item')
    expect(work.length).toBeGreaterThan(0)
    await call('submitPlan', { handoverId })
    await approve(handoverId)
    const assign = site().jira.assignWorkItems
    let asked = 0
    // Jira never got the first request, and Handover cannot know that.
    site().jira.assignWorkItems = () => {
      asked += 1
      return Promise.reject(new Error('Connection closed before the answer'))
    }
    await expect(drain('applyHandover', { handoverId })).rejects.toThrow('Connection closed')
    site().jira.assignWorkItems = (...args) => {
      asked += 1
      return assign(...args)
    }
    expect(await call<Step>('applyHandover', { handoverId })).toMatchObject({ state: 'paused' })
    expect((await plan(handoverId)).handover.status).toBe('applying')
    expect(asked).toBe(1)
    site().clock.advance(unconfirmedWaitMs)
    await drain('applyHandover', { handoverId })

    const unconfirmed = (await items(handoverId)).filter(
      ({ reason }) => reason === 'BULK_UNCONFIRMED',
    )
    expect(unconfirmed.map(({ id }) => id).sort()).toEqual(work.map(({ id }) => id).sort())
    expect(asked).toBe(1)

    // One was moved by hand meanwhile, so Retry has one fewer to ask Jira for.
    const [byHand] = work
    const changed = site().jira.state.workItems.find(({ id }) => id === byHand?.refId)
    if (changed) changed.assignee = successor
    expect(await call('retryFailed', { handoverId })).toEqual({ retried: work.length })
    await drain('applyHandover', { handoverId })
    expect(
      site()
        .jira.bulk.tasks.flatMap(({ workItemIds }) => workItemIds)
        .sort(),
    ).toEqual(
      work
        .slice(1)
        .map(({ refId }) => refId)
        .sort(),
    )
    for (const { id, refId } of work) {
      expect(site().jira.state.workItems.find((each) => each.id === refId)?.assignee).toBe(
        successor,
      )
      expect((await movesOf(handoverId, id)).map(({ result }) => result as string)).toEqual([
        'failed',
        'applied',
      ])
    }
    expect((await plan(handoverId)).handover.status).toBe('done')
  })

  test('a page for more than fifty successors finishes after a lost answer, with notes people added kept', async () => {
    const people = Array.from(
      { length: 119 },
      (_, index) => `712020:cccccccc-0000-4000-8000-${String(index).padStart(12, '0')}`,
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
        id: String(60_000 + index),
        key: `PAY-${60_000 + index}`,
        assignee: admin,
        open: true,
      })
    }
    await call('choosePageSpace', { spaceId: site().confluence.state.spaces[0]?.id })
    const handoverId = await ready()
    const added = (await items(handoverId)).filter(({ refId }) => Number(refId) >= 60_000)
    for (const [index, item] of added.entries()) {
      await edit(handoverId, item.id, 'successor', people[index] ?? '')
    }
    await call('submitPlan', { handoverId })
    await approve(handoverId)

    const page = () => {
      const found = site().confluence.state.pages.find(({ title }) =>
        title.startsWith('Handover HO-'),
      )
      if (!found) throw new Error('No handover page')
      return found
    }
    const headings = () =>
      [...(page().body ?? '').matchAll(/<h3>For <ac:link><ri:user ri:account-id="([^"]+)"/g)].map(
        ([, accountId]) => accountId,
      )
    const write = site().confluence.writePageBody
    site().clock.tickMs = 4_000
    expect(await call<Step>('writeHandoverPage', { handoverId })).toMatchObject({
      state: 'running',
    })
    // The next write reaches Confluence and its answer is lost.
    site().confluence.writePageBody = async (...args) => {
      await write(...args)
      site().confluence.writePageBody = write
      throw new Error('Connection closed after the accepted page write')
    }
    await expect(call('writeHandoverPage', { handoverId })).rejects.toThrow('accepted page write')
    page().body = `<p>Ask the team about the keys.</p>${page().body ?? ''}`
    // The next one does not reach it at all.
    site().confluence.failNext('writePageBody', 'unavailable')
    await screen('writeHandoverPage', { handoverId })
    await drain('writeHandoverPage', { handoverId })

    expect(headings().sort()).toEqual([successor, ...people].sort())
    expect(page().body).toContain('<p>Ask the team about the keys.</p>')
    expect(
      site().confluence.state.pages.filter(({ title }) => title.startsWith('Handover HO-')),
    ).toHaveLength(1)
    const names = [...(page().body ?? '').matchAll(/ac:name="name">(handover[^<]*)</g)].map(
      ([, name]) => name,
    )
    expect(names.sort()).toEqual(['handover', 'handover-2', 'handover-3'])
  })
})

// What version 2.0.0, the one in production before this release, leaves on a site when its Create
// sample stops after Jira made the filter but before the answer arrived: its seven tables, and
// records and objects with no reference.
const interruptedOnProductionVersion = async (): Promise<void> => {
  const runner = new MigrationRunner(forgeSqlClient(connection()) as unknown as SqlClient)
  for (const { name, statement } of migrations.slice(0, 7)) runner.enqueue(name, statement)
  await runner.run()
  const { jira, jsm, confluence, settings } = site()
  const { id, key, name } = confluence.state.spaces[0] ?? { id: '', key: '', name: '' }
  const space = { id, key, name }
  await settings.write('setting:page-space', space)
  const samplePlan = await planSample({ jira, jsm, settings } as unknown as SamplePorts)
  const { me, project } = samplePlan
  if (!project) throw new Error('No software project')
  const description = 'Made by Handover for Try it on yourself. Remove sample data deletes it.'
  const make = async (object: SampleObject): Promise<string> => {
    switch (object.type) {
      case 'component':
        return (
          await jira.createComponent({
            name: object.name,
            description,
            projectKey: project.key,
            leadAccountId: me.accountId,
          })
        ).id
      case 'work_item':
        return (
          await jira.createWorkItem({
            projectId: project.id,
            typeId: project.workItemTypeId,
            summary: object.name,
            assigneeAccountId: me.accountId,
            labels: ['handover-sample'],
          })
        ).id
      default:
        return (
          await jira.createFilter({
            name: object.name,
            description,
            jql: `project = "${project.key}"`,
            projectId: project.id,
          })
        ).id
    }
  }
  for (const object of sampleObjects.filter(({ seq }) => seq <= 8)) {
    const refId = await make(object)
    const answered = object.type !== 'filter'
    await connection().execute(
      'INSERT INTO sample_record (created_by, seq, object_type, ref_id, parent_ref, status) VALUES (?, ?, ?, ?, ?, ?)',
      [
        me.accountId,
        object.seq,
        object.type,
        answered ? refId : null,
        project.key,
        answered ? 'created' : 'creating',
      ],
    )
  }
  await connection().execute('INSERT INTO key_value (entry_key, value_json) VALUES (?, ?)', [
    'setting:page-space',
    JSON.stringify(space),
  ])
  await connection().execute(
    "INSERT INTO step_state (handover_id, phase, step, cursor_json, done, processed) VALUES (0, 'sample', 'sample', ?, 0, 7)",
    [JSON.stringify({ version: 1, job: 'make', plan: samplePlan })],
  )
}

// Forge puts a minor version on every installed site by itself, and sends no upgrade event for it.
describe('a site that got this version without an upgrade event', () => {
  test('says the database is being set up and starts it on the first call, then works', async () => {
    close = await openSite()
    await interruptedOnProductionVersion()
    expect(await screen('getViewer')).toMatchObject({ ok: true })
    const notReady = { ok: false, code: 'SCHEMA_NOT_READY' }
    expect(await screen('listHandovers')).toEqual(notReady)
    expect(runtime.queued).toBe(1)
    const before = structuredClone(ownership())
    for (const name of ['getSample', 'makeSample', 'removeSample']) {
      expect(await screen(name), name).toEqual(notReady)
    }
    expect(await screen('applyHandover', { handoverId: '1' })).toEqual(notReady)
    expect(await ai('handover-my-inheritance')).toMatchObject(notReady)
    expect(ownership()).toEqual(before)

    await migrate()
    const queued = runtime.queued
    expect(await screen('listHandovers')).toMatchObject({ ok: true })
    expect(await screen('getSample')).toMatchObject({ ok: true })
    expect(runtime.queued).toBe(queued)
  })
})

describe('a sample begun by the version in production', () => {
  test('is finished, handed over and removed after the upgrade, without taking what Handover cannot prove it made', async () => {
    close = await openSite()
    await interruptedOnProductionVersion()
    await migrate()
    const { jira, confluence } = site()
    const filterName = 'Sample: team sprint filter'
    const [unproven] = jira.state.filters.filter(({ name }) => name === filterName)
    const summary = () => call<SampleSummary>('getSample')
    expect(await summary()).toMatchObject({ job: 'make', finished: false })

    await drain('makeSample')
    expect(await summary()).toMatchObject({
      finished: true,
      unresolved: [{ type: 'filter', count: 1, name: filterName }],
    })
    for (const { type, name } of sampleObjects.filter(({ type }) => type === 'work_item')) {
      expect(
        jira.state.workItems.filter(({ summary: text }) => text === name),
        type,
      ).toHaveLength(1)
    }
    const own = jira.state.filters.filter(({ name }) =>
      name.startsWith(`${filterName} (handover-sample-`),
    )
    expect(own.map(({ name }) => name)).toEqual([
      expect.stringMatching(/\(handover-sample-[0-9a-f]{12}\)$/),
    ])

    const { handoverId } = await start()
    await prepare(handoverId)
    await call<SampleOnlyAnswer>('includeSampleOnly', { handoverId })
    await chooseDefault(handoverId)
    const planned = await items(handoverId)
    const titles = planned.filter(({ included }) => included).map(({ title }) => title)
    expect(titles).toEqual(expect.arrayContaining(['Sample Payments API', own[0]?.name]))
    expect(titles).not.toContain(filterName)
    await call('submitPlan', { handoverId })
    await approve(handoverId)
    await drain('applyHandover', { handoverId })
    expect(jira.state.filters.find(({ id }) => id === own[0]?.id)?.owner).toBe(successor)
    expect(jira.state.filters.find(({ id }) => id === unproven?.id)?.owner).toBe(admin)

    await drain('removeSample')
    const names = new Set(sampleObjects.map(({ name }) => name))
    expect(jira.state.workItems.filter(({ summary: text }) => names.has(text))).toEqual([])
    expect(jira.state.workItems.some(({ summary: text }) => text.includes('Offboarding:'))).toBe(
      false,
    )
    expect(jira.state.components.some(({ name }) => names.has(name))).toBe(false)
    expect(confluence.state.pages.filter(({ title }) => names.has(title))).toHaveLength(2)
    expect(jira.state.filters.some(({ id }) => id === unproven?.id)).toBe(true)
    expect(await summary()).toMatchObject({
      kept: 2,
      unresolved: [{ type: 'filter', count: 1, name: filterName }],
    })
  })
})
