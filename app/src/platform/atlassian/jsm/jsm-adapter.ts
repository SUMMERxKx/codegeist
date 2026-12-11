import { productPath, readJson, type ProductHttp } from '../product-http'
import type { JsmPort, ServiceDesk } from './jsm-port'

type ServiceDesksAnswer = {
  values?: ServiceDesk[]
  isLastPage?: boolean
}

const serviceDesksPerPage = 50

export const jsmAdapter = (http: ProductHttp): JsmPort => ({
  listServiceDesks: async (max: number) => {
    const desks: ServiceDesk[] = []
    for (let start = 0; start < max; start += serviceDesksPerPage) {
      const answer = await http({
        method: 'GET',
        path: productPath`/rest/servicedeskapi/servicedesk?start=${start}&limit=${serviceDesksPerPage}`,
      })
      const page = (await readJson(answer)) as ServiceDesksAnswer
      const values = page.values ?? []
      desks.push(
        ...values.map(({ id, projectKey, projectName }) => ({ id, projectKey, projectName })),
      )
      if (page.isLastPage !== false || values.length === 0) break
    }
    return desks.slice(0, max)
  },
})
