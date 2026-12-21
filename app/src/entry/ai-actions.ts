import { jiraAccessCheck } from '../features/access/jira-access-check'
import { prepareHandoversKey } from '../platform/atlassian/app-permission'
import { productPortsAsUser } from '../platform/atlassian/product-ports-as-user'
import { aiHandlers, type AiAnswer, type AiToolName } from './ai-tools'
import { routePorts } from './route-ports'

export type ActionContext = { principal?: { accountId?: unknown } }

// Who is asking comes from Atlassian's context, never from the inputs, which the model fills in.
const accountIdOf = (context: ActionContext | undefined): string | undefined => {
  const accountId = context?.principal?.accountId
  return typeof accountId === 'string' ? accountId : undefined
}

const handlers = aiHandlers(routePorts)

const action =
  (name: AiToolName) =>
  (payload: unknown, context?: ActionContext): Promise<AiAnswer> =>
    handlers[name](
      accountIdOf(context),
      jiraAccessCheck(productPortsAsUser().jira, prepareHandoversKey()),
      payload,
    )

export const listOpen = action('handover-list-open')
export const summary = action('handover-summary')
export const items = action('handover-items')
export const myInheritance = action('handover-my-inheritance')
export const findPerson = action('handover-find-person')
export const start = action('handover-start')
export const carryOn = action('handover-continue')
export const updateItems = action('handover-update-items')
export const submit = action('handover-submit')
