import { productPath, readJson, type ProductHttp } from '../product-http'
import type { GlobalPermission, JiraPort, JiraUser } from './jira-port'

type MyPermissionsAnswer = {
  permissions?: Record<string, { havePermission?: boolean } | undefined>
}

type UserAnswer = { accountId: string; accountType?: string; active?: boolean }

const usersPerPage = 100

const accountTypeOf = (value: string | undefined): JiraUser['accountType'] =>
  value === 'atlassian' || value === 'app' || value === 'customer' ? value : 'unknown'

const toJiraUser = (user: UserAnswer): JiraUser => ({
  accountId: user.accountId,
  accountType: accountTypeOf(user.accountType),
  active: user.active === true,
})

export const jiraAdapter = (http: ProductHttp): JiraPort => {
  const hasGlobalPermission = async (permission: GlobalPermission) => {
    const answer = await http({
      method: 'GET',
      path: productPath`/rest/api/3/mypermissions?permissions=${permission}`,
    })
    const body = (await readJson(answer)) as MyPermissionsAnswer
    return body.permissions?.[permission]?.havePermission === true
  }

  const listUsers = async (max: number) => {
    const users: JiraUser[] = []
    for (let startAt = 0; startAt < max; startAt += usersPerPage) {
      const answer = await http({
        method: 'GET',
        path: productPath`/rest/api/3/users/search?startAt=${startAt}&maxResults=${usersPerPage}`,
      })
      const page = (await readJson(answer)) as UserAnswer[]
      users.push(...page.map(toJiraUser))
      if (page.length < usersPerPage) break
    }
    return users.slice(0, max)
  }

  return { hasGlobalPermission, listUsers }
}
