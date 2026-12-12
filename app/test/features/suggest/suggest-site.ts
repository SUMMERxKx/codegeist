import { scanHandover } from '../../../src/features/scan/scan-handover'
import { suggestHandover } from '../../../src/features/suggest/suggest-handover'
import type { ItemType } from '../../../src/platform/db/items-port'
import type { Step } from '../../../src/shared/step'
import { siteAdmin, type DevSite } from '../../fakes/dev-site'
import { untilSettled } from '../sample/sample-site'

export const me = siteAdmin.accountId
export const sam = '712020:aaaaaaaa-0000-4000-8000-000000000002'
export const ana = '712020:aaaaaaaa-0000-4000-8000-000000000003'
export const tom = '712020:aaaaaaaa-0000-4000-8000-000000000004'
export const appAccount = '557058:bbbbbbbb-0000-4000-8000-000000000001'
export const customer = 'qm:cccccccc-0000-4000-8000-000000000001'

export const payOne = '10020'
export const payTwo = '10021'

export const scannedFor = async (site: DevSite, leaverAccountId = me) => {
  const { handover } = await site.handovers.start({
    leaverAccountId,
    leaverName: 'Ines Garcia',
    startedBy: me,
    source: 'admin_page',
    requestKey: null,
  })
  await untilSettled(() => scanHandover(site, siteAdmin, { handoverId: handover.id }))
  return handover
}

export const suggestSlice = (site: DevSite, handoverId: string): Promise<Step> =>
  suggestHandover(site, siteAdmin, { handoverId })

export const suggestAll = (site: DevSite, handoverId: string): Promise<Step[]> =>
  untilSettled(() => suggestSlice(site, handoverId))

const itemOf = (site: DevSite, itemId: string) =>
  site.items.state.rows.find(({ id }) => id === itemId)

export const suggestionsFor = (
  site: DevSite,
  handoverId: string,
  itemType: ItemType,
  refId: string,
) =>
  site.suggestions.state.rows
    .filter((row) => {
      const item = itemOf(site, row.itemId)
      return row.handoverId === handoverId && item?.itemType === itemType && item.refId === refId
    })
    .sort((a, b) => a.rank - b.rank)
    .map(({ accountId, score, reasons }) => ({ accountId, score, reasons }))

export const suggestedPeople = (
  site: DevSite,
  handoverId: string,
  itemType: ItemType,
  refId: string,
) => suggestionsFor(site, handoverId, itemType, refId).map(({ accountId }) => accountId)

export const everySuggestion = (site: DevSite, handoverId: string) =>
  site.suggestions.state.rows
    .filter((row) => row.handoverId === handoverId)
    .map((row) => {
      const item = itemOf(site, row.itemId)
      return `${String(item?.itemType)} ${String(item?.refId)} #${String(row.rank)} ${row.accountId} ${String(row.score)} ${row.reasons.map(({ kind }) => kind).join('+')}`
    })
    .sort()

export const workItem = (site: DevSite, id: string) => {
  const found = site.jira.state.workItems.find((item) => item.id === id)
  if (!found) throw new Error(`No work item ${id}`)
  return found
}

export const withoutGraph = (site: DevSite) => {
  site.graph.failNext('listTeamsOf', 'unavailable')
}
