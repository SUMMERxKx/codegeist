import { beforeEach, describe, expect, test, vi } from 'vitest'
import { handlers, type Handler } from '../../src/entry/routes'
import type { AccessCheck } from '../../src/shared/pipeline'
import { devSite, siteAdmin, type DevSite } from '../fakes/dev-site'

const holding = (isJiraAdmin: boolean, mayPrepare: boolean): AccessCheck => ({
  isJiraAdmin: () => Promise.resolve(isJiraAdmin),
  mayPrepare: () => Promise.resolve(mayPrepare),
})

const jiraAdmin = holding(true, false)
const preparer = holding(false, true)
const nobody = holding(false, false)

const preparerActions = [
  'getViewer',
  'findPeople',
  'startHandover',
  'getRequestPanel',
  'listHandovers',
  'getPlan',
  'listItems',
  'listSuccessors',
  'scanHandover',
  'scanAgain',
  'suggestHandover',
  'editItem',
  'includeSampleOnly',
  'setDefaultSuccessor',
  'submitPlan',
]

const adminActions = [
  'getReadiness',
  'getPageSpaces',
  'choosePageSpace',
  'getAiWrites',
  'chooseAiWrites',
  'getSample',
  'makeSample',
  'removeSample',
  'sendBack',
  'cancelHandover',
  'changePreparer',
  'checkPlan',
  'checkAgain',
  'approvePlan',
  'applyHandover',
  'writeHandoverPage',
  'retryFailed',
]

const payloads: Record<string, unknown> = {
  findPeople: { query: 'Sam' },
  startHandover: { leaverAccountId: '712020:aaaaaaaa-0000-4000-8000-000000000002' },
  getRequestPanel: { requestKey: 'ITH-1' },
  choosePageSpace: { spaceId: '1' },
  chooseAiWrites: { allowed: 'true' },
  listItems: { handoverId: '1', product: 'jira' },
  listSuccessors: { handoverId: '1', afterCount: '1', afterAccountId: '712020:sam' },
  editItem: { handoverId: '1', itemId: '1', field: 'note', value: 'x' },
  setDefaultSuccessor: {
    handoverId: '1',
    accountId: '712020:aaaaaaaa-0000-4000-8000-000000000002',
    onlyUnchosen: 'true',
  },
  approvePlan: { handoverId: '1', mark: '0' },
  changePreparer: { handoverId: '1', accountId: '712020:aaaaaaaa-0000-4000-8000-000000000002' },
}

const payloadFor = (name: string) => payloads[name] ?? { handoverId: '1' }

let site: DevSite
let served: Map<string, Handler>

const call = (name: string, check: AccessCheck) => {
  const handle = served.get(name)
  if (!handle) throw new Error(`No route ${name}`)
  return handle(siteAdmin.accountId, check, payloadFor(name))
}

beforeEach(async () => {
  vi.spyOn(console, 'info').mockImplementation(() => undefined)
  site = await devSite()
  served = new Map(handlers(() => site))
})

describe('who may call each backend action', () => {
  test('every action the screens call is in exactly one of the two lists', () => {
    expect([...served.keys()].sort()).toEqual([...preparerActions, ...adminActions].sort())
  })

  test.each(adminActions)('%s is refused to a preparer, and changes nothing', async (name) => {
    const before = structuredClone({
      handovers: site.handovers.state.rows,
      items: site.items.state.rows,
      log: site.actionLog.state.entries,
    })

    await expect(call(name, preparer)).resolves.toEqual({ ok: false, code: 'NOT_ALLOWED' })
    expect({
      handovers: site.handovers.state.rows,
      items: site.items.state.rows,
      log: site.actionLog.state.entries,
    }).toEqual(before)
  })

  test.each(preparerActions)('%s is open to a preparer', async (name) => {
    await expect(call(name, preparer)).resolves.not.toMatchObject({ code: 'NOT_ALLOWED' })
  })

  test.each([...preparerActions, ...adminActions])('%s is open to a Jira admin', async (name) => {
    await expect(call(name, jiraAdmin)).resolves.not.toMatchObject({ code: 'NOT_ALLOWED' })
  })

  test.each([...preparerActions, ...adminActions])(
    '%s is refused to someone with neither permission',
    async (name) => {
      await expect(call(name, nobody)).resolves.toEqual({ ok: false, code: 'NOT_ALLOWED' })
    },
  )

  test.each([...preparerActions, ...adminActions])(
    '%s waits for the database of a new version, and starts setting it up',
    async (name) => {
      site.schema.state.applied.pop()
      const before = structuredClone(site.jira.state)

      const answer = await call(name, jiraAdmin)

      expect(site.jira.state).toEqual(before)
      if (name === 'getViewer') expect(site.schema.state.starts).toBe(0)
      else expect(site.schema.state.starts).toBe(1)
      if (name === 'getViewer' || name === 'getReadiness')
        expect(answer).toMatchObject({ ok: true })
      else expect(answer).toEqual({ ok: false, code: 'SCHEMA_NOT_READY' })
    },
  )

  test('someone without permission does not start setting up the database', async () => {
    site.schema.state.applied.pop()

    await expect(call('getPlan', nobody)).resolves.toEqual({ ok: false, code: 'NOT_ALLOWED' })
    expect(site.schema.state.starts).toBe(0)
  })

  test('the viewer answer says which role the caller has', async () => {
    await expect(call('getViewer', preparer)).resolves.toEqual({
      ok: true,
      value: { role: 'preparer' },
    })
    await expect(call('getViewer', jiraAdmin)).resolves.toEqual({
      ok: true,
      value: { role: 'admin' },
    })
  })
})
