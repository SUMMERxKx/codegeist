import type { RowDataPacket } from 'mysql2'
import { expect } from 'vitest'
import * as actions from '../../src/entry/ai-actions'
import type { AiAnswer, AiToolName } from '../../src/entry/ai-tools'
import { migrate } from '../../src/entry/jobs'
import { handler } from '../../src/entry/resolvers'
import type { Plan } from '../../src/features/handover/get-plan'
import type { ItemsAnswer, PlannedItem } from '../../src/features/handover/list-items'
import type { SuccessorsAnswer } from '../../src/features/handover/list-successors'
import type { StartAnswer } from '../../src/features/handover/start-handover'
import { prepareHandoversKey } from '../../src/platform/atlassian/app-permission'
import type { Product, SuccessorCount } from '../../src/platform/db/items-port'
import type { Envelope } from '../../src/shared/pipeline'
import type { Step } from '../../src/shared/step'
import { devSite, siteAdmin } from '../fakes/dev-site'
import { emptyDatabase } from '../platform/db/tidb'
import { connection, runtime, site } from './forge-runtime'

export const admin = siteAdmin.accountId
export const successor = '712020:aaaaaaaa-0000-4000-8000-000000000002'
export const preparer = '712020:aaaaaaaa-0000-4000-8000-000000000003'

let actor = admin

export const as = (accountId: string): void => {
  actor = accountId
  site().jira.state.globalPermissions =
    accountId === admin ? ['ADMINISTER'] : [prepareHandoversKey()]
  const person = site().jira.state.users.find((user) => user.accountId === accountId)
  if (!person) throw new Error(`Unknown actor ${accountId}`)
  site().jira.state.myself = { accountId, displayName: person.displayName }
  site().confluence.state.me = accountId
}

export const openSite = async (): Promise<() => Promise<void>> => {
  const database = await emptyDatabase()
  runtime.connection = database.connection
  runtime.site = await devSite()
  runtime.queued = 0
  as(admin)
  return async () => {
    await database.drop()
    runtime.connection = null
    runtime.site = null
  }
}

export const openJourney = async (): Promise<() => Promise<void>> => {
  const close = await openSite()
  await migrate()
  await migrate()
  return close
}

export const screen = async <T = unknown>(
  name: string,
  payload: unknown = {},
): Promise<Envelope<T>> =>
  (await handler(
    { call: { functionKey: name, payload }, context: {} },
    { principal: { accountId: actor } },
  )) as Envelope<T>

export const value = async <T>(answer: Promise<Envelope<T>>): Promise<T> => {
  const result = await answer
  expect(result, JSON.stringify(result)).toMatchObject({ ok: true })
  if (!result.ok) throw new Error(result.code)
  return result.value
}

export const call = <T = unknown>(name: string, payload: unknown = {}): Promise<T> =>
  value(screen<T>(name, payload))

export const aiActions: Record<AiToolName, typeof actions.start> = {
  'handover-list-open': actions.listOpen,
  'handover-summary': actions.summary,
  'handover-items': actions.items,
  'handover-my-inheritance': actions.myInheritance,
  'handover-find-person': actions.findPerson,
  'handover-start': actions.start,
  'handover-continue': actions.carryOn,
  'handover-update-items': actions.updateItems,
  'handover-submit': actions.submit,
}

export const ai = (name: AiToolName, payload: unknown = {}): Promise<AiAnswer> =>
  aiActions[name](payload, { principal: { accountId: actor } })

export const aiValue = async <T>(name: AiToolName, payload: unknown = {}): Promise<T> =>
  value(ai(name, payload) as Promise<Envelope<T>>)

export const slicesOf = async (name: string, payload: unknown = {}): Promise<number> => {
  for (let slice = 1; slice <= 300; slice += 1) {
    const step = await call<Step>(name, payload)
    if (step.state === 'done') return slice
    expect(step.state).toBe('running')
  }
  throw new Error(`${name} did not finish`)
}

export const drain = async (name: string, payload: unknown = {}): Promise<void> => {
  await slicesOf(name, payload)
}

export const start = (leaverAccountId = admin, requestKey?: string): Promise<StartAnswer> =>
  call('startHandover', { leaverAccountId, ...(requestKey ? { requestKey } : {}) })

export const plan = (handoverId: string): Promise<Plan> => call('getPlan', { handoverId })

export const items = async (handoverId: string): Promise<PlannedItem[]> => {
  const all: PlannedItem[] = []
  for (const product of ['jira', 'confluence', 'jsm'] satisfies Product[]) {
    let after: ItemsAnswer['next'] = null
    do {
      const page: ItemsAnswer = await call('listItems', {
        handoverId,
        product,
        ...(after ? { afterType: after.itemType, afterId: after.id } : {}),
      })
      all.push(...page.items)
      after = page.next
    } while (after)
  }
  return all
}

export const successors = async (handoverId: string): Promise<SuccessorCount[]> => {
  const { review } = await plan(handoverId)
  const all = [...review.successors]
  while (all.length < review.successorTotal) {
    const last = all.at(-1)
    const page: SuccessorsAnswer = await call('listSuccessors', {
      handoverId,
      afterCount: String(last?.count),
      afterAccountId: last?.accountId,
    })
    if (page.successors.length === 0) throw new Error('The successor list ended early')
    all.push(...page.successors)
  }
  return all
}

export const prepare = async (handoverId: string): Promise<void> => {
  const before = structuredClone(ownership())
  await drain('scanHandover', { handoverId })
  await drain('suggestHandover', { handoverId })
  expect(ownership()).toEqual(before)
}

export const edit = (handoverId: string, itemId: string, field: string, value: string) =>
  call('editItem', { handoverId, itemId, field, value })

export const chooseDefault = (handoverId: string, accountId = successor) =>
  call('setDefaultSuccessor', { handoverId, accountId, onlyUnchosen: 'false' })

export const approve = async (handoverId: string): Promise<void> => {
  const before = structuredClone(ownership())
  await drain('checkPlan', { handoverId })
  const checked = await plan(handoverId)
  await expect(call('approvePlan', { handoverId, mark: checked.review.mark })).resolves.toEqual({
    approved: true,
  })
  expect(ownership()).toEqual(before)
}

export const rows = async (query: string, params: string[] = []): Promise<RowDataPacket[]> =>
  (await connection().execute<RowDataPacket[]>(query, params))[0]

export const ownership = () => {
  const { jira, confluence } = site()
  return {
    projects: jira.state.projects.map(({ id, lead }) => ({ id, lead })),
    components: jira.state.components.map(({ id, lead }) => ({ id, lead })),
    filters: jira.state.filters.map(({ id, owner }) => ({ id, owner })),
    dashboards: jira.state.dashboards.map(({ id, owner }) => ({ id, owner })),
    workItems: jira.state.workItems.map(({ id, assignee }) => ({ id, assignee })),
    pages: confluence.state.pages.map(({ id, owner }) => ({ id, owner })),
  }
}
