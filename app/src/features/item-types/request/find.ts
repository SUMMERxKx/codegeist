import { defineCollector } from '../collector'
import { serviceProjectKeys } from '../service-project-keys'
import { workItemFound } from '../work-item-found'

type Page = { keys: string[] | null; token: string | null }

export const findRequests = defineCollector<Page>({
  first: { keys: null, token: null },
  collect: async ({ jira, jsm }, { leaver }, page) => {
    if (page.keys === null) {
      const keys = await serviceProjectKeys(jsm)
      return keys.length === 0
        ? { skipped: 'NO_SERVICE_PROJECT' }
        : { found: [], next: { keys, token: null } }
    }
    const requests = await jira.findOpenRequestsReportedBy(page.keys, leaver, page.token)
    return {
      found: requests.values.map(workItemFound('request')),
      next: requests.next === null ? null : { keys: page.keys, token: requests.next },
    }
  },
})
