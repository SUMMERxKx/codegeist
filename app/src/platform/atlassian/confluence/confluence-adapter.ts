import { productPath, readJson, type ProductHttp } from '../product-http'
import type { ConfluencePort, ConfluenceSpace } from './confluence-port'

type SpacesAnswer = { results?: ConfluenceSpace[] }

export const confluenceAdapter = (http: ProductHttp): ConfluencePort => ({
  listSpaces: async (limit: number) => {
    const answer = await http({
      method: 'GET',
      path: productPath`/wiki/api/v2/spaces?limit=${limit}`,
    })
    const body = (await readJson(answer)) as SpacesAnswer
    return (body.results ?? []).map(({ id, key, name }) => ({ id, key, name }))
  },
})
