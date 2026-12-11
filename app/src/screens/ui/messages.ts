import type { TeamSignal } from '../../features/handover/get-plan'
import type { Handover, HandoverStatus } from '../../features/handover/list-handovers'
import type { SkipReason as ScanSkipReason } from '../../features/item-types/collector'
import type { SkipReason } from '../../features/sample/plan-sample'
import type { RefusedCount, SampleCount, SampleSummary } from '../../features/sample/sample-summary'
import type { CollectorName } from '../../features/scan/collectors'
import type { Readiness } from '../../features/setup/check-readiness'
import type { ItemMode, ItemType, Product } from '../../features/item-types/item-kinds'
import type { Reason, ReasonSource } from '../../features/suggest/reasons'
import type { ErrorCode } from '../../shared/errors'

type Check = keyof Readiness

export const checkLabels: Record<Check | 'jiraAdmin', string> = {
  jiraAdmin: 'You are a Jira admin',
  confluence: 'Confluence is connected',
  teamworkGraph: 'Teamwork Graph answers',
  otherUsers: 'Other active people exist',
  serviceProjects: 'A service project exists',
  database: 'Database is set up',
}

const errorWords: Record<ErrorCode, string> = {
  NOT_ALLOWED: 'You do not have permission for this.',
  INVALID_INPUT: 'Handover could not read that request. Reload the page and try again.',
  NOT_VISIBLE:
    'The product answered "not found". It may not be on this site, or you cannot see it.',
  REFUSED: 'Atlassian turned this down. The app logs say which call and why.',
  RATE_LIMITED: 'Atlassian asked Handover to slow down. Try again in a minute.',
  PRODUCT_NOT_CONNECTED: 'Handover is not installed in this product on this site.',
  PRODUCT_UNAVAILABLE: 'The product did not answer. Try again in a minute.',
  SCHEMA_NOT_READY: 'The database is still being set up. Try again in a minute.',
  UNKNOWN: 'Something went wrong. Try again, and check the app logs if it keeps happening.',
}

export const wordsForError = (code: ErrorCode): string => errorWords[code]

export const notAdminWords =
  'Only Jira admins can use Get started. Ask a Jira admin, or a site admin, to open it.'

const people = (count: number) =>
  count === 1 ? '1 other active person' : `${count} other active people`

const withoutTeamsWords =
  'Suggestions use Jira and Confluence history, then the default successor, without shared teams.'

const lineWords: { [C in Check]: (line: Readiness[C]) => string } = {
  confluence: (line) =>
    line.reason === 'CONNECTED'
      ? 'Handover can read Confluence spaces.'
      : 'Install Handover in Confluence on this site to find pages and write handover pages.',
  teamworkGraph: (line) =>
    line.reason === 'ANSWERS'
      ? `It knows ${line.count === 1 ? '1 team' : `${line.count} teams`} you are in. Suggestions include people who share a team with the leaver.`
      : `It answered, but knows no team you are in. ${withoutTeamsWords}`,
  otherUsers: (line) => {
    if (line.reason === 'NONE') {
      return 'Nobody else is active on this site. Invite a second person to hand work to.'
    }
    return line.reason === 'AT_LEAST' ? `At least ${people(line.count)}.` : `${people(line.count)}.`
  },
  serviceProjects: (line) =>
    line.reason === 'FOUND'
      ? line.names.join(', ')
      : 'Optional. Needed only for starting a handover from an offboarding request.',
  database: (line) =>
    line.reason === 'READY'
      ? 'All tables are in place.'
      : `Setting up: ${line.count} steps to go. Reload in a minute.`,
}

const graphFailureWords = (code: ErrorCode): string =>
  code === 'NOT_ALLOWED'
    ? `Teamwork Graph refused Handover. An organization admin may need to approve its access. ${withoutTeamsWords}`
    : `Teamwork Graph did not answer. ${withoutTeamsWords}`

const failureWords = (check: Check, code: ErrorCode): string =>
  check === 'teamworkGraph' ? graphFailureWords(code) : wordsForError(code)

export const wordsForLine = <C extends Check>(check: C, line: Readiness[C]): string =>
  line.state === 'attention' && line.reason === 'FAILED'
    ? failureWords(check, line.code ?? 'UNKNOWN')
    : lineWords[check](line)

type SampleObjectType = SampleCount['type']

const sampleNouns: Record<SampleObjectType, [string, string]> = {
  component: ['component', 'components'],
  work_item: ['work item', 'work items'],
  filter: ['filter', 'filters'],
  dashboard: ['dashboard', 'dashboards'],
  page: ['page', 'pages'],
  request: ['request', 'requests'],
}

const listed = (parts: string[]): string =>
  parts.length <= 1
    ? parts.join('')
    : `${parts.slice(0, -1).join(', ')} and ${String(parts.at(-1))}`

export const madeWords = (made: SampleCount[]): string =>
  listed(made.map(({ type, count }) => `${count} ${sampleNouns[type][count === 1 ? 0 : 1]}`))

export const placesWords = (places: SampleSummary['places']): string =>
  listed([places.project, places.space, places.serviceProject].flatMap((place) => place ?? []))

export const skippedWords: Record<SkipReason, string> = {
  NO_SOFTWARE_PROJECT:
    'No work items, filter, dashboard or component: there is no software project you can create work items in.',
  NO_WORK_ITEM_TYPE:
    'No work items, filter, dashboard or component: the software project has no work item type Handover can use.',
  NO_PAGE_SPACE: 'No pages: choose where handover pages go above, then create the sample again.',
  NO_SERVICE_PROJECT: 'No offboarding request: there is no service project on this site.',
  NO_SIMPLE_REQUEST_TYPE:
    'No offboarding request: none of the request types you can raise needs only a summary.',
  REQUEST_REFUSED:
    'No offboarding request: Jira Service Management turned down the request type Handover chose. It may have a form to fill in, or rules for who can raise it. The rest of the sample does not need it.',
}

export const refusedTitle = 'Some of the sample could not be removed'

export const refusedWords = (
  { type, count, name }: RefusedCount,
  places: SampleSummary['places'],
): string => {
  const project = places.project ?? 'the sample project'
  switch (type) {
    case 'work_item':
      return `${count === 1 ? '1 work item' : `${count} work items`} in ${project}: removing them needs the Delete work items permission in that project, which you do not have. A project admin can add you to a role that has it, then press Remove sample again. Or delete them yourself: search for labels = handover-sample in ${project}.`
    case 'component':
      return `The component "${name}" in ${project}: removing it needs you to administer that project. A project admin can add you to its Administrators role, then press Remove sample again. Or they can delete it under Components in ${project}.`
    case 'filter':
    case 'dashboard':
      return `The ${type} "${name}": Jira did not let you delete it. Delete it yourself from the ${type === 'filter' ? 'Filters' : 'Dashboards'} page, or ask a Jira admin.`
    case 'request':
      return `The offboarding request in ${places.serviceProject ?? 'the service project'}: removing it needs the Delete work items permission in that service project. A project admin can add you to a role that has it, then press Remove sample again. Or they can delete it from its queue.`
    case 'page':
      return `The sample pages in ${places.space ?? 'the page space'}: delete them yourself in Confluence.`
  }
}

export const keptPagesWords = (kept: number): string =>
  kept === 1
    ? 'The sample page stays in Confluence. Delete it there when you no longer need it.'
    : `The ${kept} sample pages stay in Confluence. Delete them there when you no longer need them.`

export const notVisibleWords = (count: number): string =>
  `${count === 1 ? '1 sample object was' : `${count} sample objects were`} already gone, or you cannot see ${count === 1 ? 'it' : 'them'}.`

export const pausedWords = (until: string): string =>
  `Atlassian asked Handover to slow down. It carries on by itself at ${new Date(until).toISOString().slice(11, 16)} UTC. Keep this page open.`

export const busyWords =
  'Someone else is working on the sample right now. This carries on when they finish.'

export const productWords: Record<Product, string> = {
  jira: 'Jira',
  confluence: 'Confluence',
  jsm: 'Service Management',
}

export const kindWords: Record<ItemType, string> = {
  work_item: 'Work item',
  project_lead: 'Project lead',
  component_lead: 'Component lead',
  release_driver: 'Release driver',
  filter: 'Filter',
  dashboard: 'Dashboard',
  blocked_project: 'Project that blocks apps',
  page: 'Page',
  blogpost: 'Blog post',
  whiteboard: 'Whiteboard',
  database: 'Database',
  folder: 'Folder',
  smart_link: 'Smart link',
  space_owner: 'Space owner',
  blocked_space: 'Space that blocks apps',
  approval: 'Approval waiting on them',
  request: 'Open request they raised',
}

export const modeLozenges: Record<ItemMode, { words: string; appearance: 'success' | 'moved' }> = {
  auto: { words: 'Automatic', appearance: 'success' },
  manual: { words: 'Checklist', appearance: 'moved' },
}

export const searchWords: Record<CollectorName, string> = {
  project_leads: 'Project leads',
  component_leads: 'Component leads',
  release_drivers: 'Release drivers',
  work_items: 'Open work items',
  filters: 'Filters',
  dashboards: 'Dashboards',
  confluence_content: 'Confluence pages and other content',
  space_owners: 'Confluence space owners',
  approvals: 'Approvals waiting on them',
  requests: 'Open requests they raised',
  blocked_projects: 'Projects that block apps',
  blocked_spaces: 'Spaces that block apps',
}

export const notSearchedWords: Record<ScanSkipReason, string> = {
  NOT_VISIBLE: 'Atlassian answered "not found". It may not be on this site, or you cannot see it.',
  NOT_ALLOWED: 'You do not have permission to search it.',
  PRODUCT_NOT_CONNECTED: 'Handover is not installed in that product on this site.',
  NO_SERVICE_PROJECT: 'There is no service project on this site.',
}

export const itemsWords = (count: number): string => (count === 1 ? '1 item' : `${count} items`)

export const planSummaryWords = (automatic: number, checklist: number): string =>
  `${itemsWords(automatic + checklist)} found: ${automatic} can move automatically, ${checklist} ${checklist === 1 ? 'goes' : 'go'} on the checklist.`

export const scanProgressWords = (searched: number, total: number): string =>
  `${searched} of ${total} searches done`

export const scanBusyWords =
  'Someone else is scanning this handover right now. This carries on when they finish.'

export const statusLozenges: Record<
  HandoverStatus,
  { words: string; appearance: 'inprogress' | 'new' }
> = {
  scanning: { words: 'Scanning', appearance: 'inprogress' },
  preparing: { words: 'Preparing', appearance: 'new' },
}

export const handoverLabel = ({ number, leaverName }: Pick<Handover, 'number' | 'leaverName'>) =>
  `HO-${number} ${leaverName === null || leaverName === '' ? 'Unnamed account' : leaverName}`

export const itemKindWords = ({
  itemType,
  context,
}: {
  itemType: ItemType
  context: Record<string, string | number | null>
}): string => {
  const place = context['projectKey'] ?? context['spaceKey'] ?? null
  return itemType === 'component_lead' || itemType === 'release_driver'
    ? `${kindWords[itemType]}, ${String(place)}`
    : kindWords[itemType]
}

export const sourceWords: Record<ReasonSource, string> = {
  jira: 'Jira',
  confluence: 'Confluence',
  teamwork_graph: 'Teamwork Graph',
  handover: 'Handover',
}

const times = (count: number) => (count === 1 ? 'once' : `${count} times`)

const reasonWords = ({ kind, count, place }: Reason): string => {
  switch (kind) {
    case 'commented':
      return `Commented ${times(count)}`
    case 'edited':
      return `Edited ${times(count)}`
    case 'same_team':
      return 'Same team as the leaver'
    case 'leads_project':
      return `Leads ${String(place)}`
    case 'active_in_project':
      return `Active in ${String(place)} lately`
    case 'default_successor':
      return 'Default successor'
  }
}

export const reasonChipWords = (reason: Reason): string =>
  `${reasonWords(reason)} · ${sourceWords[reason.source]}`

export const suggestProgressWords = (done: number, total: number): string =>
  `${done} of ${total} items`

export const suggestionRuleWords =
  'Each suggestion shows its evidence and where it came from. Items with no evidence suggest the default successor: the person with the most evidence across this handover.'

export const teamSignalWords: Record<Exclude<TeamSignal, 'found'>, string> = {
  none: 'Teamwork Graph knows no team for this leaver, so suggestions use Jira and Confluence history.',
  unavailable:
    'Teamwork Graph did not answer, so suggestions leave out shared teams and use Jira and Confluence history.',
}

export const noStrongMatchWords = 'No strong match'

export const notSuggestedYetWords = 'Not suggested yet'

export const noSuccessorWords = 'No successor needed'

export const suggestBusyWords =
  'Someone else is suggesting successors for this handover right now. This carries on when they finish.'

export const scanAgainBusyWords =
  'Someone else is working on this handover right now. Scan again when they finish.'
