import type { ContentType } from '../../../platform/atlassian/confluence/confluence-port'
import type { ItemType } from '../../../platform/db/items-port'
import { defineCollector } from '../collector'

const itemTypeOf: Record<ContentType, ItemType> = {
  page: 'page',
  blogpost: 'blogpost',
  whiteboard: 'whiteboard',
  database: 'database',
  embed: 'smart_link',
  folder: 'folder',
}

export const findConfluenceContent = defineCollector<string | null>({
  first: null,
  collect: async ({ confluence }, { leaver }, cursor) => {
    const page = await confluence.findContentOwnedBy(leaver, cursor)
    return {
      found: page.values.map(({ id, type, title, spaceKey, path }) => ({
        itemType: itemTypeOf[type],
        refId: id,
        title,
        url: path,
        context: { spaceKey },
      })),
      next: page.next,
    }
  },
})
