import type { WorkItem } from '../../../platform/atlassian/jira/jira-port'
import { defineCollector } from '../collector'
import { serviceProjectKeys } from '../service-project-keys'
import { workItemFound } from '../work-item-found'

type Page = { keys: string[] | null; token: string | null; more: boolean; queue: WorkItem[] }

export const approvalChecksPerCall = 10

const rest = (page: Page, queue: WorkItem[]): Page | null =>
  queue.length === 0 && !page.more ? null : { ...page, queue }

// Jira's pendingBy also matches approvers who already answered, so each request's
// approvals are read to keep only those still waiting on the leaver.
export const findApprovals = defineCollector<Page>({
  first: { keys: null, token: null, more: true, queue: [] },
  collect: async ({ jira, jsm }, { leaver }, page) => {
    if (page.keys === null) {
      const keys = await serviceProjectKeys(jsm)
      return keys.length === 0
        ? { skipped: 'NO_SERVICE_PROJECT' }
        : { found: [], next: { ...page, keys } }
    }
    if (page.queue.length === 0) {
      const search = await jira.findRequestsAwaitingApprovalBy(page.keys, leaver, page.token)
      const next = { ...page, token: search.next, more: search.next !== null }
      return { found: [], next: rest(next, search.values) }
    }
    const checking = page.queue.slice(0, approvalChecksPerCall)
    const waiting = await Promise.all(
      checking.map(async (request) => (await jsm.approversWaiting(request.key)).includes(leaver)),
    )
    return {
      found: checking.filter((_, index) => waiting[index]).map(workItemFound('approval')),
      next: rest(page, page.queue.slice(approvalChecksPerCall)),
    }
  },
})
