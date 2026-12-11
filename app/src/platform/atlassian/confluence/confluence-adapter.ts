import { productPath, readJson, type ProductHttp } from '../product-http'
import type { ConfluencePage, ConfluencePort, ConfluenceSpace } from './confluence-port'

type Results<Value> = { results?: Value[] }

const pageLimit = 5

export const confluenceAdapter = (http: ProductHttp): ConfluencePort => {
  const get = async (path: string) => readJson(await http({ method: 'GET', path }))

  return {
    listSpaces: async (limit: number) => {
      const body = (await get(
        productPath`/wiki/api/v2/spaces?limit=${limit}`,
      )) as Results<ConfluenceSpace>
      return (body.results ?? []).map(({ id, key, name }) => ({ id, key, name }))
    },

    findPages: async (spaceId, title) => {
      const body = (await get(
        productPath`/wiki/api/v2/pages?space-id=${spaceId}&title=${title}&limit=${pageLimit}`,
      )) as Results<ConfluencePage>
      return (body.results ?? []).map(({ id, title: pageTitle }) => ({ id, title: pageTitle }))
    },

    createPage: async (page) => {
      const answer = await http({
        method: 'POST',
        path: '/wiki/api/v2/pages',
        body: {
          spaceId: page.spaceId,
          status: 'current',
          title: page.title,
          body: { representation: 'storage', value: page.storageBody },
        },
      })
      const { id, title } = (await readJson(answer)) as ConfluencePage
      return { id, title }
    },
  }
}
