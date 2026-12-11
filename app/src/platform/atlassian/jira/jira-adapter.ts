import { productPath, readJson, type ProductHttp } from '../product-http'
import type { GlobalPermission, JiraPort } from './jira-port'

type MyPermissionsAnswer = {
  permissions?: Record<string, { havePermission?: boolean } | undefined>
}

export const jiraAdapter = (http: ProductHttp): JiraPort => ({
  hasGlobalPermission: async (permission: GlobalPermission) => {
    const answer = await http({
      method: 'GET',
      path: productPath`/rest/api/3/mypermissions?permissions=${permission}`,
    })
    const body = (await readJson(answer)) as MyPermissionsAnswer
    return body.permissions?.[permission]?.havePermission === true
  },
})
