import type { LivePage } from '../../platform/atlassian/confluence/confluence-port'
import type { ItemType, StoredItem } from '../../platform/db/items-port'
import type { ApplyPorts } from './apply-ports'

export type LiveItem = {
  owner: string | null
  blocked: 'archived' | 'not_allowed' | null
  move: (accountId: string) => Promise<void>
}

export type Mover = (
  ports: Pick<ApplyPorts, 'jira' | 'confluence'>,
  item: StoredItem,
) => Promise<LiveItem>

export const pageVersionMessage = 'Owner changed by Handover'

const owned = async (
  owner: Promise<string | null>,
  move: (accountId: string) => Promise<void>,
): Promise<LiveItem> => ({ owner: await owner, blocked: null, move })

const pageBlock = (page: LivePage): LiveItem['blocked'] => {
  if (page.status !== 'current') return 'archived'
  return page.canEdit ? null : 'not_allowed'
}

export const movers: Partial<Record<ItemType, Mover>> = {
  project_lead: ({ jira }, { refId }) =>
    owned(jira.getProjectLead(refId), (to) => jira.changeProjectLead(refId, to)),
  component_lead: ({ jira }, { refId }) =>
    owned(jira.readComponentLead(refId), (to) => jira.changeComponentLead(refId, to)),
  filter: ({ jira }, { refId }) =>
    owned(jira.readFilterOwner(refId), (to) => jira.changeFilterOwner(refId, to)),
  dashboard: ({ jira }, { refId }) =>
    owned(jira.readDashboardOwner(refId), (to) => jira.changeDashboardOwner(refId, to)),
  page: async ({ confluence }, { refId }) => {
    const page = await confluence.readPage(refId)
    return {
      owner: page.ownerId,
      blocked: pageBlock(page),
      move: (to) => confluence.changePageOwner(page, to, pageVersionMessage),
    }
  },
}
