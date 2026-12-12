import { defineCollector } from '../collector'

export const findSpaceOwners = defineCollector<string | null>({
  first: null,
  collect: async ({ confluence }, { leaver }, cursor) => {
    const page = await confluence.listSpaceOwners(cursor)
    return {
      found: page.values
        .filter(({ ownerAccountId }) => ownerAccountId === leaver)
        .map(({ id, key, name }) => ({
          itemType: 'space_owner',
          refId: id,
          title: `${name} (${key})`,
          url: `/wiki/spaces/${key}`,
          context: { spaceKey: key },
        })),
      next: page.next,
    }
  },
})
