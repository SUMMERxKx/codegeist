import { applyHandover } from '../../../src/features/apply/apply-handover'
import { approvePlan } from '../../../src/features/apply/approve-plan'
import { checkPlan } from '../../../src/features/apply/check-plan'
import { getPlan } from '../../../src/features/handover/get-plan'
import { submitPlan } from '../../../src/features/review/submit-plan'
import { scanHandover } from '../../../src/features/scan/scan-handover'
import { suggestHandover } from '../../../src/features/suggest/suggest-handover'
import type { Handover } from '../../../src/platform/db/handovers-port'
import type { ItemType, StoredItem } from '../../../src/platform/db/items-port'
import type { Caller } from '../../../src/shared/pipeline'
import { devSite, siteAdmin, type DevSite } from '../../fakes/dev-site'
import { untilSettled } from '../sample/sample-site'

export const leaver = siteAdmin.accountId
export const sam = '712020:aaaaaaaa-0000-4000-8000-000000000002'
export const ana = '712020:aaaaaaaa-0000-4000-8000-000000000003'
export const tom = '712020:aaaaaaaa-0000-4000-8000-000000000004'
export const approver: Caller = { accountId: '712020:approver', role: 'admin' }
export const otherAdmin: Caller = { accountId: '712020:other-admin', role: 'admin' }

export const movedKinds: ItemType[] = [
  'project_lead',
  'component_lead',
  'filter',
  'dashboard',
  'work_item',
  'page',
]

export type ApplySite = { site: DevSite; handover: Handover; ref: { handoverId: string } }

// The recorded site's filter, dashboard and work items already belong to the admin who
// recorded it, so that admin is the leaver here; the leaver is also given the PAY project,
// its component and the recorded page, so every kind Handover moves is in the plan.
export const preparedSite = async (): Promise<ApplySite> => {
  const site = await devSite()
  site.jira.state.projects = site.jira.state.projects.map((project) =>
    project.key === 'PAY' ? { ...project, lead: leaver } : project,
  )
  site.jira.state.components = site.jira.state.components.map((component) => ({
    ...component,
    lead: leaver,
  }))
  site.confluence.state.pages = site.confluence.state.pages.map((page) =>
    page.id === '200001' ? { ...page, owner: leaver } : page,
  )
  const started = await site.handovers.start({
    leaverAccountId: leaver,
    leaverName: 'Ines Garcia',
    startedBy: approver.accountId,
    source: 'admin_page',
    requestKey: null,
  })
  const ref = { handoverId: started.handover.id }
  await untilSettled(() => scanHandover(site, approver, ref))
  await untilSettled(() => suggestHandover(site, approver, ref))
  await site.items.chooseForAll(ref.handoverId, ana, movedKinds, false, 'admin')
  return { site, handover: started.handover, ref }
}

export const itemsOf = (site: DevSite, itemType?: ItemType): StoredItem[] =>
  site.items.state.rows.filter((row) => itemType === undefined || row.itemType === itemType)

export const itemOf = (site: DevSite, itemType: ItemType): StoredItem => {
  const [item] = itemsOf(site, itemType)
  if (!item) throw new Error(`No ${itemType} in the plan`)
  return item
}

export const submitted = async ({ site, ref }: ApplySite) => {
  await submitPlan(site, approver, ref)
}

export const checked = async ({ site, ref }: ApplySite, caller = approver) =>
  untilSettled(() => checkPlan(site, caller, ref))

export const approved = async ({ site, ref }: ApplySite, caller = approver) => {
  const plan = await getPlan(site, approver, ref)
  return approvePlan(site, caller, { ...ref, mark: plan.review.mark })
}

export const applied = async ({ site, ref }: ApplySite, caller = approver) =>
  untilSettled(() => applyHandover(site, caller, ref))

export const readyToApply = async (prepared?: ApplySite): Promise<ApplySite> => {
  const ready = prepared ?? (await preparedSite())
  await submitted(ready)
  await checked(ready)
  await approved(ready)
  return ready
}
