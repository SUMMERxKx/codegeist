import type { StoredItem } from '../../platform/db/items-port'
import type { Reason } from '../../platform/db/suggestions-port'
import { countEach } from './count-each'
import { itemProject } from './item-project'
import type { Lookups } from './lookups'
import { orWhenMissing } from './missing'
import type { Evidence } from './rank-candidates'
import { reasons } from './reasons'
import type { SuggestPorts } from './suggest-ports'

export type EvidenceSources = {
  ports: Pick<SuggestPorts, 'jira' | 'confluence'>
  lookups: Lookups
  teammates: string[]
}

const touches = async (
  { jira, confluence }: EvidenceSources['ports'],
  item: StoredItem,
): Promise<[string, Reason][]> => {
  switch (item.itemType) {
    case 'work_item':
      return [...countEach(await orWhenMissing(jira.listCommentAuthors(item.refId), []))].map(
        ([accountId, count]) => [accountId, reasons.commented(count)],
      )
    case 'page':
      return [...countEach(await orWhenMissing(confluence.listPageEditors(item.refId), []))].map(
        ([accountId, count]) => [accountId, reasons.edited(count)],
      )
    default:
      return []
  }
}

const inProject = async (
  lookups: Lookups,
  item: StoredItem,
  projectKey: string,
): Promise<[string, Reason][]> => {
  const lead = item.itemType === 'project_lead' ? null : await lookups.projectLead(projectKey)
  const active = await lookups.mostActive(projectKey)
  return [
    ...(lead === null ? [] : [[lead, reasons.leadsProject(projectKey)] as [string, Reason]]),
    ...active.map((accountId): [string, Reason] => [
      accountId,
      reasons.activeInProject(projectKey),
    ]),
  ]
}

export const gatherEvidence = async (
  sources: EvidenceSources,
  item: StoredItem,
): Promise<Evidence> => {
  const projectKey = itemProject(item)
  const found = [
    ...(await touches(sources.ports, item)),
    ...(projectKey === null ? [] : await inProject(sources.lookups, item, projectKey)),
    ...sources.teammates.map((accountId): [string, Reason] => [accountId, reasons.sameTeam]),
  ]
  const evidence: Evidence = new Map()
  for (const [accountId, reason] of found) {
    evidence.set(accountId, [...(evidence.get(accountId) ?? []), reason])
  }
  return evidence
}
