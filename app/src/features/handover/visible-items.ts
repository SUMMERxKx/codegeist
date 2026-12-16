import type { ConfluenceReadRef } from '../../platform/atlassian/confluence/confluence-port'
import type { JiraReadRef } from '../../platform/atlassian/jira/jira-port'
import type { ItemType, StoredItem } from '../../platform/db/items-port'
import { AppError } from '../../shared/errors'
import type { Access } from '../../shared/pipeline'
import type { HandoverPorts } from './handover-ports'

type Place =
  | { product: 'jira'; kind: JiraReadRef['kind'] }
  | { product: 'confluence'; kind: ConfluenceReadRef['kind'] }

const jira = (kind: JiraReadRef['kind']): Place => ({ product: 'jira', kind })
const confluence = (kind: ConfluenceReadRef['kind']): Place => ({ product: 'confluence', kind })

const placeOf: Record<ItemType, Place> = {
  work_item: jira('issue'),
  approval: jira('issue'),
  request: jira('issue'),
  project_lead: jira('project'),
  blocked_project: jira('project'),
  component_lead: jira('component'),
  release_driver: jira('version'),
  filter: jira('filter'),
  dashboard: jira('dashboard'),
  page: confluence('content'),
  blogpost: confluence('content'),
  whiteboard: confluence('content'),
  database: confluence('content'),
  folder: confluence('content'),
  smart_link: confluence('content'),
  space_owner: confluence('space'),
  blocked_space: confluence('space'),
}

// A whole product refusing the caller shows them none of its items. Any other failure means the
// items could not be checked, and is passed on rather than counted as hidden.
const orNoneWhenRefused = async (read: Promise<string[]>): Promise<string[]> => {
  try {
    return await read
  } catch (error) {
    if (error instanceof AppError && (error.code === 'NOT_VISIBLE' || error.code === 'NOT_ALLOWED'))
      return []
    throw error
  }
}

export type VisibleItems<Item> = { items: Item[]; hidden: number }

// The one check between a stored item and someone reading its title, note, link or reasons: can
// they see the object in Jira or Confluence now? Only a Jira admin may ask past a filter's sharing.
export const visibleItems = async <Item extends StoredItem>(
  ports: Pick<HandoverPorts, 'jira' | 'confluence'>,
  access: Access,
  items: Item[],
): Promise<VisibleItems<Item>> => {
  const jiraRefs: JiraReadRef[] = []
  const confluenceRefs: ConfluenceReadRef[] = []
  for (const { itemType, refId: id, context } of items) {
    const place = placeOf[itemType]
    if (place.product === 'confluence') confluenceRefs.push({ kind: place.kind, id })
    else {
      const projectKey = context['projectKey']
      jiraRefs.push({
        kind: place.kind,
        id,
        ...(typeof projectKey === 'string' ? { projectKey } : {}),
      })
    }
  }
  const reach = access === 'admin' ? 'all' : 'visible'
  const readable = new Set(
    (
      await Promise.all([
        jiraRefs.length === 0 ? [] : orNoneWhenRefused(ports.jira.readable(jiraRefs, reach)),
        confluenceRefs.length === 0
          ? []
          : orNoneWhenRefused(ports.confluence.readable(confluenceRefs)),
      ])
    ).flat(),
  )
  const visible = items.filter(({ itemType, refId }) =>
    readable.has(`${placeOf[itemType].kind}/${refId}`),
  )
  return { items: visible, hidden: items.length - visible.length }
}
