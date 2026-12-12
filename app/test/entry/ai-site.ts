import { vi } from 'vitest'
import { aiHandlers, type AiAnswer, type AiToolName } from '../../src/entry/ai-tools'
import type { LogSource } from '../../src/platform/db/action-log-port'
import type { AccessCheck } from '../../src/shared/pipeline'
import type { DevSite } from '../fakes/dev-site'
import { ana, approver, preparedSite, sam, type ApplySite } from '../features/apply/apply-site'

export const holding = (isJiraAdmin: boolean, mayPrepare: boolean): AccessCheck => ({
  isJiraAdmin: () => Promise.resolve(isJiraAdmin),
  mayPrepare: () => Promise.resolve(mayPrepare),
})

export const jiraAdmin = holding(true, false)
export const preparer = holding(false, true)
export const nobody = holding(false, false)

export type Asking = {
  site: DevSite
  ask: (
    tool: AiToolName,
    payload?: Record<string, unknown>,
    as?: { accountId: string | undefined; check: AccessCheck },
  ) => Promise<AiAnswer>
}

export const asApprover = { accountId: approver.accountId, check: jiraAdmin }
export const asSam = { accountId: sam, check: preparer }

export const portsFor = (site: DevSite) => (source: LogSource) => ({
  ...site,
  actionLog: site.actionLog.from(source),
})

export type AiSite = ApplySite & Asking

export const asking = (site: DevSite): Asking => {
  const handlers = aiHandlers(portsFor(site))
  return {
    site,
    ask: (tool, payload = {}, as = asApprover) =>
      handlers[tool](as.accountId, as.check, { ...payload }),
  }
}

export const aiAllowed = async ({ site }: { site: DevSite }) => {
  await site.settings.write('setting:ai-writes', true)
}

export const quietLogs = () => vi.spyOn(console, 'info').mockImplementation(() => undefined)

export const preparedForAi = async (): Promise<AiSite> => {
  quietLogs()
  const prepared = await preparedSite()
  await aiAllowed(prepared)
  return { ...prepared, ...asking(prepared.site) }
}

export const snapshot = ({ site }: { site: DevSite }) =>
  structuredClone({
    handovers: site.handovers.state.rows,
    items: site.items.state.rows,
    log: site.actionLog.state.entries,
    steps: site.steps.state,
  })

export const reason = 'Ines asked for this in chat'

export { ana, sam }
