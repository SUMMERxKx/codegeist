import { describe, expect, test, vi } from 'vitest'
import { sampleLabel, sampleObjects } from '../../../src/features/sample/sample-objects'
import { siteAdmin } from '../../fakes/dev-site'
import {
  itOperations,
  lastOf,
  makeSlice,
  productObjects,
  readySite,
  recordsOf,
  removeSlice,
  untilSettled,
} from './sample-site'

const me = siteAdmin.accountId

const sampleSummaries = [
  'Payments retry job drops failed webhooks',
  'Rotate the payments API signing key',
  'Write the runbook for card refund failures',
  'Upgrade the payments service to Node 24',
  'Review alert thresholds for checkout latency',
  'Hand over on-call notes for the payments API',
]

describe('making the sample', () => {
  test('makes the whole footprint for the caller and answers done', async () => {
    const site = await readySite()

    const steps = await untilSettled(() => makeSlice(site))

    expect(lastOf(steps)).toEqual({ state: 'done', done: 12, total: 12 })
    const sampleItems = site.jira.state.workItems.filter(({ labels }) =>
      labels.includes(sampleLabel),
    )
    expect(sampleItems.map(({ summary }) => summary)).toEqual(sampleSummaries)
    for (const item of sampleItems) {
      expect(item).toMatchObject({ projectKey: 'PAY', assignee: me, reporter: me })
    }
    expect(site.jira.state.components).toContainEqual({
      id: expect.any(String) as string,
      name: 'Sample Payments API',
      description: expect.stringMatching(/Reference: handover-sample-[0-9a-f]{12}$/) as string,
      projectKey: 'PAY',
      lead: me,
    })
    expect(site.jira.state.filters).toContainEqual(
      expect.objectContaining({
        name: 'Sample: team sprint filter',
        owner: me,
        projectId: '10000',
      }),
    )
    expect(site.jira.state.dashboards).toContainEqual(
      expect.objectContaining({ name: 'Sample: team dashboard', owner: me, projectId: '10000' }),
    )
    expect(
      site.confluence.state.pages.filter(({ owner, type }) => owner === me && type === 'page'),
    ).toEqual([
      expect.objectContaining({ title: 'Sample: payments API runbook', spaceId: itOperations.id }),
      expect.objectContaining({ title: 'Sample: team onboarding notes', spaceId: itOperations.id }),
    ])
    expect(site.jira.state.workItems).toContainEqual(
      expect.objectContaining({
        projectKey: 'ITH',
        summary: expect.stringMatching(
          /^Offboarding: Ines Garcia \(handover-sample-[0-9a-f]{12}\)$/,
        ) as string,
        reporter: me,
      }),
    )
  })

  test('records every object, in the fixed order, with the id the product gave it', async () => {
    const site = await readySite()

    await untilSettled(() => makeSlice(site))

    const records = recordsOf(site)
    expect(records.map(({ seq }) => seq)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
    expect(records.map(({ objectType }) => objectType)).toEqual([
      'component',
      ...Array<string>(6).fill('work_item'),
      'filter',
      'dashboard',
      'page',
      'page',
      'request',
    ])
    expect(records.every(({ status }) => status === 'created')).toBe(true)
    const ids = new Set([
      ...site.jira.state.workItems.map(({ id }) => id),
      ...site.jira.state.filters.map(({ id }) => id),
      ...site.jira.state.dashboards.map(({ id }) => id),
      ...site.jira.state.components.map(({ id }) => id),
      ...site.confluence.state.pages.map(({ id }) => id),
    ])
    for (const { refId } of records) expect(ids).toContain(refId)
  })

  test('a record is written before its object is made', async () => {
    const site = await readySite()
    const createComponent = site.jira.createComponent.bind(site.jira)
    let recordedFirst: unknown
    site.jira.createComponent = (component) => {
      recordedFirst = recordsOf(site)
      return createComponent(component)
    }

    await makeSlice(site)

    expect(recordedFirst).toEqual([
      { seq: 1, objectType: 'component', status: 'creating', refId: null },
    ])
  })

  test('runs in short slices, each answering its progress, until all is made', async () => {
    const site = await readySite()
    site.clock.tickMs = 3_000

    const steps = await untilSettled(() => makeSlice(site))

    expect(steps.length).toBeGreaterThan(2)
    const done = steps.map((step) => ('done' in step ? step.done : -1))
    expect(done).toEqual([...done].sort((a, b) => a - b))
    expect(steps.slice(0, -1).every(({ state }) => state === 'running')).toBe(true)
    expect(lastOf(steps)).toEqual({ state: 'done', done: 12, total: 12 })
  })

  test('a closed browser resumes from the saved place without making anything twice', async () => {
    const site = await readySite()
    site.clock.tickMs = 3_000
    await makeSlice(site)
    await makeSlice(site)
    const madeBeforeClosing = recordsOf(site).length

    site.clock.advance(3_600_000)
    await untilSettled(() => makeSlice(site))

    expect(madeBeforeClosing).toBeLessThan(12)
    expect(recordsOf(site)).toHaveLength(12)
    expect(
      site.jira.state.workItems.filter(({ labels }) => labels.includes(sampleLabel)),
    ).toHaveLength(6)
  })

  test('the resumed slices keep the project, space and service project chosen at the start', async () => {
    const site = await readySite()
    site.clock.tickMs = 3_000
    await makeSlice(site)

    await site.settings.write('setting:page-space', {
      id: '98306',
      key: 'PAY',
      name: 'Payments team',
    })
    await untilSettled(() => makeSlice(site))

    expect(site.confluence.state.pages.filter(({ spaceId }) => spaceId === '98306')).toEqual([])
  })

  test.each([
    [1, 'component'],
    [2, 'work item'],
    [8, 'filter'],
    [9, 'dashboard'],
    [10, 'page'],
    [12, 'request'],
  ])(
    'a crash after the product made object %i (%s) leaves it recorded, and the next slice adopts it',
    async (seq) => {
      const site = await readySite()
      const markCreated = site.sampleRecords.markCreated.bind(site.sampleRecords)
      vi.spyOn(site.sampleRecords, 'markCreated').mockImplementation((at, refId) =>
        at === seq ? Promise.reject(new Error('Forge function timed out')) : markCreated(at, refId),
      )
      await expect(untilSettled(() => makeSlice(site))).rejects.toThrow('timed out')
      expect(recordsOf(site).find((record) => record.seq === seq)).toMatchObject({
        status: 'creating',
        refId: null,
      })

      vi.mocked(site.sampleRecords.markCreated).mockImplementation(markCreated)
      await untilSettled(() => makeSlice(site))

      expect(
        site.jira.state.workItems.filter(({ labels }) => labels.includes(sampleLabel)),
      ).toHaveLength(6)
      expect(
        site.jira.state.components.filter(({ name }) => name === 'Sample Payments API'),
      ).toHaveLength(1)
      expect(
        site.jira.state.filters.filter(({ name }) => name === 'Sample: team sprint filter'),
      ).toHaveLength(1)
      expect(
        site.jira.state.dashboards.filter(({ name }) => name === 'Sample: team dashboard'),
      ).toHaveLength(1)
      expect(
        site.confluence.state.pages.filter(({ owner, type }) => owner === me && type === 'page'),
      ).toHaveLength(2)
      expect(
        site.jira.state.workItems.filter(({ summary }) => summary.startsWith('Offboarding')),
      ).toHaveLength(1)
      expect(recordsOf(site).every(({ status }) => status === 'created')).toBe(true)
    },
  )

  test('an attempt nothing can be proven about stays unresolved, and the object is made once', async () => {
    const site = await readySite()
    site.jira.failNext('createFilter', 'consent-required')
    await expect(makeSlice(site)).rejects.toMatchObject({ name: 'NEEDS_AUTHENTICATION_ERR' })

    expect(lastOf(await untilSettled(() => makeSlice(site)))).toMatchObject({ state: 'done' })

    expect(
      site.jira.state.filters.filter(({ name }) => name === 'Sample: team sprint filter'),
    ).toHaveLength(1)
    expect(
      recordsOf(site)
        .filter(({ seq }) => seq === 8)
        .map(({ status }) => status),
    ).toEqual(['unresolved', 'created'])
  })

  test('an object whose making was interrupted is taken back by the reference it carries', async () => {
    const site = await readySite()
    for (const { seq } of sampleObjects) {
      const markCreated = site.sampleRecords.markCreated.bind(site.sampleRecords)
      const crash = vi
        .spyOn(site.sampleRecords, 'markCreated')
        .mockImplementation((at, refId) =>
          at === seq ? Promise.reject(new Error('timed out')) : markCreated(at, refId),
        )
      await expect(untilSettled(() => makeSlice(site))).rejects.toThrow('timed out')
      crash.mockRestore()
    }

    await untilSettled(() => makeSlice(site))

    expect(recordsOf(site).map(({ status }) => status)).toEqual(sampleObjects.map(() => 'created'))
  })

  test('two interrupted attempts at one object leave one unresolved record', async () => {
    const site = await readySite()
    site.jira.failNext('createFilter', 'unavailable')
    await makeSlice(site)
    site.jira.failNext('createFilter', 'unavailable')
    await makeSlice(site)

    await untilSettled(() => makeSlice(site))

    expect(
      recordsOf(site)
        .filter(({ seq }) => seq === 8)
        .map(({ status }) => status),
    ).toEqual(['unresolved', 'created'])
  })

  test('an answer that turned the object down leaves nothing unresolved', async () => {
    const site = await readySite()
    site.jira.failNext('createFilter', 'refused')
    expect(lastOf(await untilSettled(() => makeSlice(site)))).toEqual({
      state: 'failed',
      code: 'REFUSED',
    })

    await untilSettled(() => makeSlice(site))

    expect(
      recordsOf(site)
        .filter(({ seq }) => seq === 8)
        .map(({ status }) => status),
    ).toEqual(['not_made', 'created'])
  })

  test('a begun record from before objects carried a reference is never matched by name', async () => {
    const site = await readySite()
    await untilSettled(() => makeSlice(site))
    const row = site.sampleRecords.state.rows.find(({ seq }) => seq === 8)
    const theirs = row?.refId
    Object.assign(row ?? {}, { status: 'creating', refId: null, marker: null })

    await untilSettled(() => makeSlice(site))

    expect(recordsOf(site).filter(({ seq }) => seq === 8)).toEqual([
      { seq: 8, objectType: 'filter', status: 'unresolved', refId: null },
      {
        seq: 8,
        objectType: 'filter',
        status: 'created',
        refId: expect.not.stringMatching(theirs ?? '') as string,
      },
    ])
  })

  test('a page title someone else already uses is left to them', async () => {
    const site = await readySite()
    site.confluence.state.pages.push({
      id: '999',
      title: 'Sample: payments API runbook',
      type: 'page',
      spaceId: itOperations.id,
      owner: me,
      path: null,
      editors: [],
    })

    await untilSettled(() => makeSlice(site))

    const page = recordsOf(site).find(({ objectType }) => objectType === 'page')
    expect(page?.refId).not.toBe('999')
    expect(site.confluence.state.pages.find(({ id }) => id === page?.refId)?.title).toMatch(
      /^Sample: payments API runbook \(handover-sample-[0-9a-f]{12}\)$/,
    )
  })

  test('a rate limit pauses making until the wait is over, then it carries on', async () => {
    const site = await readySite()
    site.jira.failNext('createDashboard', 'rate-limited')

    const paused = await untilSettled(() => makeSlice(site))

    expect(lastOf(paused)).toMatchObject({ state: 'paused' })
    await expect(untilSettled(() => makeSlice(site))).resolves.toContainEqual({
      state: 'done',
      done: 12,
      total: 12,
    })
    expect(
      site.jira.state.dashboards.filter(({ name }) => name === 'Sample: team dashboard'),
    ).toHaveLength(1)
  })

  test('a refusal fails with its code, and Try again continues where it stopped', async () => {
    const site = await readySite()
    site.jira.failNext('createWorkItem', 'not-allowed')

    expect(lastOf(await untilSettled(() => makeSlice(site)))).toEqual({
      state: 'failed',
      code: 'NOT_ALLOWED',
    })
    expect(lastOf(await untilSettled(() => makeSlice(site)))).toEqual({
      state: 'done',
      done: 12,
      total: 12,
    })
  })

  test('making it again once it is made changes nothing', async () => {
    const site = await readySite()
    await untilSettled(() => makeSlice(site))
    const made = productObjects(site)

    await expect(makeSlice(site)).resolves.toEqual({ state: 'done', done: 12, total: 12 })
    expect(productObjects(site)).toEqual(made)
  })

  test('a sample page kept from an earlier sample is reused, never duplicated', async () => {
    const site = await readySite()
    await untilSettled(() => makeSlice(site))
    await untilSettled(() => removeSlice(site))

    await untilSettled(() => makeSlice(site))

    expect(
      site.confluence.state.pages.filter(({ owner, type }) => owner === me && type === 'page'),
    ).toHaveLength(2)
    expect(
      site.jira.state.workItems.filter(({ labels }) => labels.includes(sampleLabel)),
    ).toHaveLength(6)
  })
})

describe('making the sample when the site lacks something', () => {
  const skippedOf = async (site: Awaited<ReturnType<typeof readySite>>) => {
    const steps = await untilSettled(() => makeSlice(site))
    const saved = await site.steps.read({ handoverId: '0', phase: 'sample', step: 'sample' })
    return {
      step: lastOf(steps),
      skipped: (saved?.cursor as { plan: { skipped: string[] } }).plan.skipped,
    }
  }

  test('no software project: only the pages and the request are made', async () => {
    const site = await readySite()
    site.jira.state.projects = site.jira.state.projects.filter(({ software }) => !software)

    const { step, skipped } = await skippedOf(site)

    expect(step).toEqual({ state: 'done', done: 3, total: 3 })
    expect(skipped).toEqual(['NO_SOFTWARE_PROJECT'])
    expect(recordsOf(site).map(({ objectType }) => objectType)).toEqual(['page', 'page', 'request'])
  })

  test('a project with only subtask types is skipped like a missing project', async () => {
    const site = await readySite()
    site.jira.state.workItemTypes['10000'] = [{ id: '10003', name: 'Subtask', subtask: true }]

    await expect(skippedOf(site)).resolves.toMatchObject({ skipped: ['NO_WORK_ITEM_TYPE'] })
  })

  test('a project without a Task type uses its first standard type', async () => {
    const site = await readySite()
    site.jira.state.workItemTypes['10000'] = [{ id: '10009', name: 'Story', subtask: false }]

    await expect(skippedOf(site)).resolves.toMatchObject({ skipped: [] })
  })

  test('no space chosen: everything but the pages is made', async () => {
    const site = await readySite()
    site.settings.state['setting:page-space'] = undefined

    const { step, skipped } = await skippedOf(site)

    expect(step).toEqual({ state: 'done', done: 10, total: 10 })
    expect(skipped).toEqual(['NO_PAGE_SPACE'])
    expect(
      site.confluence.state.pages.filter(({ owner, type }) => owner === me && type === 'page'),
    ).toEqual([])
  })

  test('no service project: everything but the request is made', async () => {
    const site = await readySite()
    site.jsm.state.serviceDesks = []

    await expect(skippedOf(site)).resolves.toEqual({
      step: { state: 'done', done: 11, total: 11 },
      skipped: ['NO_SERVICE_PROJECT'],
    })
  })

  test('Service Management not on the site at all reads as no service project', async () => {
    const site = await readySite()
    site.jsm.failNext('listServiceDesks', 'not-visible')

    await expect(skippedOf(site)).resolves.toMatchObject({ skipped: ['NO_SERVICE_PROJECT'] })
  })

  test('a service project whose request types all need more than a summary is skipped', async () => {
    const site = await readySite()
    for (const type of site.jsm.state.requestTypes['1'] ?? [])
      type.requiredFields.push('customfield_1')

    await expect(skippedOf(site)).resolves.toMatchObject({ skipped: ['NO_SIMPLE_REQUEST_TYPE'] })
  })

  test('an offboarding request type is preferred over others that also fit', async () => {
    const site = await readySite()
    for (const type of site.jsm.state.requestTypes['1'] ?? []) type.requiredFields = ['summary']
    const createRequest = vi.spyOn(site.jsm, 'createRequest')

    await untilSettled(() => makeSlice(site))

    expect(createRequest).toHaveBeenCalledWith(expect.objectContaining({ requestTypeId: '12' }))
  })

  test('a site lacking all three makes nothing and says why', async () => {
    const site = await readySite()
    site.jira.state.projects = site.jira.state.projects.filter(({ software }) => !software)
    site.settings.state['setting:page-space'] = undefined
    site.jsm.state.serviceDesks = []

    await expect(skippedOf(site)).resolves.toEqual({
      step: { state: 'done', done: 0, total: 0 },
      skipped: ['NO_SOFTWARE_PROJECT', 'NO_PAGE_SPACE', 'NO_SERVICE_PROJECT'],
    })
  })

  test.each(['refused', 'not-allowed'] as const)(
    'a request the service project turns down (%s) is skipped with its reason, and the rest is made',
    async (failure) => {
      const site = await readySite()
      site.jsm.failNext('createRequest', failure)

      await expect(skippedOf(site)).resolves.toEqual({
        step: { state: 'done', done: 11, total: 11 },
        skipped: ['REQUEST_REFUSED'],
      })
      expect(recordsOf(site).find(({ seq }) => seq === 12)).toMatchObject({
        objectType: 'request',
        status: 'not_made',
        refId: null,
      })
      expect(
        site.jira.state.workItems.filter(({ summary }) => summary.startsWith('Offboarding')),
      ).toEqual([])
    },
  )

  test('after a turned-down request, Remove takes away the rest and never looks for the request', async () => {
    const site = await readySite()
    site.jsm.failNext('createRequest', 'refused')
    await untilSettled(() => makeSlice(site))

    expect(lastOf(await untilSettled(() => removeSlice(site)))).toEqual({
      state: 'done',
      done: 11,
      total: 11,
    })
    expect(recordsOf(site).map(({ status }) => status)).toEqual([
      'removed',
      ...Array<string>(6).fill('removed'),
      'removed',
      'removed',
      'kept',
      'kept',
      'not_made',
    ])
  })

  test('a request type hidden from the portal, restricted or not for the caller is never chosen', async () => {
    const site = await readySite()
    site.jsm.state.requestTypes['1'] = [
      { id: '21', name: 'Offboard (hidden)', raisable: false, requiredFields: ['summary'] },
      { id: '22', name: 'Ask a question', raisable: true, requiredFields: ['summary'] },
    ]
    const createRequest = vi.spyOn(site.jsm, 'createRequest')

    await untilSettled(() => makeSlice(site))

    expect(createRequest).toHaveBeenCalledWith(expect.objectContaining({ requestTypeId: '22' }))
  })

  test('the request goes to whichever of the first service projects offers a type to raise', async () => {
    const site = await readySite()
    site.jsm.state.serviceDesks.unshift({ id: '7', projectKey: 'CLSD', projectName: 'Legal' })
    site.jsm.state.requestTypes['7'] = [
      { id: '71', name: 'Contract review', raisable: false, requiredFields: ['summary'] },
    ]
    const createRequest = vi.spyOn(site.jsm, 'createRequest')

    await untilSettled(() => makeSlice(site))

    expect(createRequest).toHaveBeenCalledWith(
      expect.objectContaining({ serviceDeskId: '1', requestTypeId: '12' }),
    )
  })

  test('an offboarding type in a later service project is preferred over others in the first', async () => {
    const site = await readySite()
    site.jsm.state.serviceDesks.push({ id: '8', projectKey: 'HR', projectName: 'People' })
    site.jsm.state.requestTypes['1'] = [
      { id: '11', name: 'Get IT help', raisable: true, requiredFields: ['summary'] },
    ]
    site.jsm.state.requestTypes['8'] = [
      { id: '81', name: 'Offboard an employee', raisable: true, requiredFields: ['summary'] },
    ]
    const createRequest = vi.spyOn(site.jsm, 'createRequest')

    await untilSettled(() => makeSlice(site))

    expect(createRequest).toHaveBeenCalledWith(
      expect.objectContaining({ serviceDeskId: '8', requestTypeId: '81' }),
    )
  })

  test('service projects with nothing the caller can raise skip the request with its reason', async () => {
    const site = await readySite()
    for (const type of site.jsm.state.requestTypes['1'] ?? []) type.raisable = false

    await expect(skippedOf(site)).resolves.toMatchObject({ skipped: ['NO_SIMPLE_REQUEST_TYPE'] })
  })

  test('failures other than a missing Service Management still stop the plan', async () => {
    const site = await readySite()
    site.jsm.failNext('listServiceDesks', 'not-allowed')

    await expect(makeSlice(site)).resolves.toEqual({ state: 'failed', code: 'NOT_ALLOWED' })
  })
})
