import { defineCollector } from '../collector'

export const findBlockedSpaces = defineCollector<string | null>({
  first: null,
  collect: async ({ confluence }, _leaver, cursor) => {
    const page = await confluence.listSpacesBlockingApps(cursor)
    return {
      found: page.values.map(({ id, key, name }) => ({
        itemType: 'blocked_space',
        refId: id,
        title: `${name} (${key})`,
        url: `/wiki/spaces/${key}`,
        context: { spaceKey: key },
      })),
      next: page.next,
    }
  },
})
