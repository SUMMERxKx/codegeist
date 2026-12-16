import type { AiChange, TeamSignal } from '../../features/handover/get-plan'
import type {
  ItemReason,
  ItemState,
  Refusal,
  StateCounts,
} from '../../features/handover/item-state'
import type { PeopleLabels, PersonLabel } from '../../features/handover/people-labels'
import type { Handover, HandoverStatus } from '../../features/handover/list-handovers'
import type { NoteState } from '../../features/request/get-request-panel'
import type { SkipReason as ScanSkipReason } from '../../features/item-types/collector'
import type { SkipReason } from '../../features/sample/plan-sample'
import type { NamedCount, SampleCount, SampleSummary } from '../../features/sample/sample-summary'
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
  NOT_ALLOWED:
    'You do not have permission for this. Preparing a handover needs the Prepare handovers permission, and approving one needs a Jira admin.',
  INVALID_INPUT: 'Handover could not read that request. Reload the page and try again.',
  NOT_VISIBLE:
    'The product answered "not found". It may not be on this site, or you cannot see it.',
  REFUSED:
    'Atlassian turned this down. Check the item there and try again. The app logs say which call and why.',
  RATE_LIMITED: 'Atlassian asked Handover to slow down. Try again in a minute.',
  CONFLICT: 'Someone changed it at the same moment. Try again.',
  PRODUCT_NOT_CONNECTED: 'Handover is not installed in this product on this site.',
  PRODUCT_UNAVAILABLE: 'The product did not answer. Try again in a minute.',
  SCHEMA_NOT_READY: 'The database is still being set up. Try again in a minute.',
  NO_PAGE_SPACE:
    'No space is chosen for handover pages. A Jira admin chooses one in Get started, under Where handover pages go.',
  LOCKED:
    'This plan is waiting for a Jira admin to approve it, so it cannot be changed. The admin approves it or sends it back to you.',
  OWN_HANDOVER:
    'You cannot prepare your own handover. Ask a Jira admin or another preparer to start it.',
  OTHER_PREPARER:
    'This person already has an open handover that someone else prepares. Ask them, or a Jira admin, to carry it on.',
  AI_WRITES_OFF:
    'AI may not change handovers on this site. A Jira admin can allow it in Handover’s Get started page.',
  BULK_UNCONFIRMED:
    'Jira did not confirm this change, and the work item does not show the new owner. Retry reads it again first, and moves it only if it still needs to move.',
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
  { type, count, name }: NamedCount,
  places: SampleSummary['places'],
): string => {
  const project = places.project ?? 'the sample project'
  switch (type) {
    case 'work_item':
      return `${count === 1 ? '1 work item' : `${count} work items`} in ${project}: removing them needs the Delete work items permission in that project, which you do not have. A project admin can add you to a role that has it, then press Remove sample again. Or delete them yourself: search for labels = handover-sample in ${project}.`
    case 'component':
      return `The component "${name}" in ${project}: removing it needs you to administer that project. A project admin can add you to its Administrators role, then press Remove sample again. Or they can delete it under Components in ${project}.`
    case 'filter':
      return `The filter "${name}": Jira did not let you delete it. If a handover moved it, its new owner can delete it from the Filters page, or a Jira admin can.`
    case 'dashboard':
      return `The dashboard "${name}": Jira lets only its owner delete a dashboard. If a handover moved it, its new owner can delete it from the Dashboards page.`
    case 'request':
      return `The offboarding request in ${places.serviceProject ?? 'the service project'}: removing it needs the Delete work items permission in that service project. A project admin can add you to a role that has it, then press Remove sample again. Or they can delete it from its queue.`
    case 'page':
      return `The sample pages in ${places.space ?? 'the page space'}: delete them yourself in Confluence.`
  }
}

export const unresolvedTitle = 'Handover could not confirm part of the sample'

export const unresolvedWords = ({ type, count, name }: NamedCount): string => {
  const what = count === 1 ? `1 ${sampleNouns[type][0]}` : `${count} ${sampleNouns[type][1]}`
  return `Making ${what}, such as "${name}", was interrupted, and nothing carrying Handover’s own reference was found. Nothing was taken over or deleted, because a matching name alone does not prove Handover made it. Remove sample looks again. If one is left over, delete it yourself.`
}

export const keptPagesWords = (kept: number): string =>
  kept === 1
    ? 'The sample page stays in Confluence. Delete it there when you no longer need it.'
    : `The ${kept} sample pages stay in Confluence. Delete them there when you no longer need them.`

export const notVisibleWords = (count: number): string =>
  `${count === 1 ? '1 sample object was' : `${count} sample objects were`} already gone, or you cannot see ${count === 1 ? 'it' : 'them'}.`

export const pausedWords = (until: string): string =>
  `Handover is waiting for Atlassian. It carries on by itself at ${new Date(until).toISOString().slice(11, 16)} UTC. Keep this page open.`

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

export const modeWords: Record<ItemMode, string> = {
  auto: 'Moves automatically',
  manual: 'On the checklist',
}

const stateLozenge = (words: string, appearance: Appearance) => ({ words, appearance })

export const stateLozenges: Record<ItemState, { words: string; appearance: Appearance }> = {
  ready: stateLozenge('Ready', 'success'),
  choose: stateLozenge('Fix needed', 'removed'),
  refused: stateLozenge('Fix needed', 'removed'),
  failed: stateLozenge('Fix needed', 'removed'),
  excluded: stateLozenge('Excluded', 'default'),
  by_hand: stateLozenge('Checklist', 'moved'),
  moved: stateLozenge('Moved', 'success'),
  changed: stateLozenge('Skipped', 'default'),
  gone: stateLozenge('Checklist', 'moved'),
  not_allowed: stateLozenge('Checklist', 'moved'),
}

export const refusalWords: Record<Refusal, string> = {
  leaver: 'That is the person who is leaving.',
  unknown: 'Jira does not know this person.',
  not_a_person: 'That account is an app or a customer, not a person.',
  inactive: 'That account is deactivated.',
  leaving: 'That person has a handover of their own.',
  not_assignable: 'That person cannot be assigned work in this project.',
  owns_filter_named_alike:
    'That person already owns a filter with this name. Rename one of the two filters in Jira first.',
}

const isRefusal = (reason: ItemReason): reason is Refusal => Object.hasOwn(refusalWords, reason)

export const itemReasonWords = (reason: ItemReason): string =>
  isRefusal(reason) ? refusalWords[reason] : wordsForError(reason)

const stateWords: Partial<Record<ItemState, string>> = {
  choose: 'Choose a person.',
  changed: 'Changed since the scan: someone else owns it now, so Handover leaves it alone.',
  gone: 'You cannot see it, or it is archived. Check it by hand.',
  not_allowed: 'You are not allowed to change it. Ask someone who can.',
}

export const itemStateWords = (state: ItemState, reason: ItemReason | null): string | undefined =>
  reason !== null && state !== 'changed' ? itemReasonWords(reason) : stateWords[state]

const nameWords = (label: PersonLabel | undefined): string =>
  label?.name === undefined || label.name === '' ? 'Unnamed account' : label.name

export const personWords = (accountId: string, label: PersonLabel | undefined): string =>
  `${nameWords(label)} · ${label?.email ?? accountId}`

// For reading, not picking: the email tells people apart, and when Jira hides it the account id
// is shown only if someone else on the page has the same name. Pickers keep personWords.
export const shownWords = (accountId: string, people: PeopleLabels): string => {
  const label = people[accountId]
  const name = nameWords(label)
  if (label?.email) return `${name} · ${label.email}`
  const sameName = Object.entries(people).some(
    ([other, person]) => other !== accountId && nameWords(person) === name,
  )
  return sameName ? `${name} · ${accountId}` : name
}

export const noSuccessorChosenWords = 'Nobody yet'

export const successorPickerWords = 'Search by name, email or account id'

export const notePlaceholderWords = 'Add a note for the successor'

export const defaultSuccessorWords =
  'Give one person every item that has no successor yet, or every item in this plan.'

export const onlyUnchosenWords = 'Only rows without a choice'

export const defaultChosenWords = (count: number): string =>
  count === 1
    ? 'The default successor now has 1 item.'
    : `The default successor now has ${count} items.`

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many)

export const whoGetsWhatWords = (
  successors: { accountId: string; count: number }[],
  people: Record<string, PersonLabel>,
): string =>
  successors.length === 0
    ? 'Nobody has been chosen yet.'
    : successors
        .map(({ accountId, count }) => `${shownWords(accountId, people)}: ${itemsWords(count)}`)
        .join('. ')

export const shownOfAllWords = (shown: number, total: number): string =>
  `Showing ${shown} of ${total} people who take items.`

export const showMorePeopleWords = 'Show more people'

export const reviewCountsWords = (states: StateCounts): string => {
  const fix = states.choose + states.refused + states.failed
  const checklist = states.by_hand + states.gone + states.not_allowed
  return [
    `${states.ready} ready`,
    `${fix} ${plural(fix, 'needs', 'need')} a fix`,
    `${states.excluded} excluded`,
    `${checklist} on the checklist`,
  ].join(', ')
}

export const submitWords =
  'Submitting locks the plan. A Jira admin then checks every item again as themselves, approves it and applies it.'

export const changedSinceScanWords = (states: StateCounts, appeared: number): string[] =>
  [
    states.changed > 0 &&
      `${plural(states.changed, '1 now belongs', `${states.changed} now belong`)} to someone else. ${plural(states.changed, 'It', 'They')} will be skipped.`,
    states.gone > 0 &&
      `${plural(states.gone, '1 is', `${states.gone} are`)} archived or hidden from you. ${plural(states.gone, 'It goes', 'They go')} to the checklist.`,
    states.not_allowed > 0 &&
      `${plural(states.not_allowed, '1 is', `${states.not_allowed} are`)} not yours to change. ${plural(states.not_allowed, 'It goes', 'They go')} to the checklist.`,
    appeared > 0 && `${plural(appeared, '1 is', `${appeared} are`)} new since the scan.`,
  ].filter((line): line is string => typeof line === 'string')

export const blockersWords = (states: StateCounts): string => {
  const blocking = states.choose + states.refused
  return `${plural(blocking, '1 item needs', `${blocking} items need`)} a successor from you before you can approve. Use the tabs below.`
}

export const checkProgressWords = (done: number, total: number): string =>
  `Checking every item again as you: ${done} of ${total}`

export const checkBusyWords =
  'Someone else is checking this plan right now. This carries on when they finish.'

export const approveWords =
  'Approving starts moving items from this tab, as you. Leads move first, then filters, dashboards, work items and pages.'

export const planChangedWords =
  'The plan changed since you opened it. It has been reloaded: look again, then approve.'

export const applyOrderWords =
  'Leads first, then filters, dashboards, work items and pages. Each item is read again just before it moves, and skipped if someone else owns it now.'

export const keepOpenWords =
  'Keep this tab open and in front. Only your open screen can act as you. If it closes, nothing is lost: Continue picks up where it stopped.'

export const movedProgressWords = (done: number, total: number): string =>
  `${done} of ${total} done`

export const resumeWords = (done: number, total: number): string =>
  `Applying stopped at ${done} of ${total}. The tab closed or lost its place. Nothing is lost.`

export const applyBusyWords =
  'Someone else is applying this handover right now. This carries on when they finish.'

export const outcomeWords = (states: StateCounts): string => {
  const checklist = states.by_hand + states.gone + states.not_allowed
  return [
    `${states.moved} moved`,
    `${states.changed} skipped`,
    `${checklist} on the checklist`,
    `${states.failed} not moved`,
  ].join(', ')
}

export const retryWords = (failed: number): string =>
  `${plural(failed, '1 item was', `${failed} items were`)} not moved. Each row says why. Retry once the cause is fixed.`

export const checklistIntroWords =
  'Handover cannot find or move these, so it never counts them as covered. Check each one by hand.'

export const pageVersionNoteWords =
  'Each page that moves gets a new version in its history, made by you.'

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

type Appearance = 'default' | 'inprogress' | 'moved' | 'new' | 'removed' | 'success'

export const statusLozenges: Record<HandoverStatus, { words: string; appearance: Appearance }> = {
  scanning: { words: 'Scanning', appearance: 'inprogress' },
  preparing: { words: 'Preparing', appearance: 'new' },
  sent_back: { words: 'Sent back', appearance: 'removed' },
  waiting: { words: 'Waiting', appearance: 'moved' },
  applying: { words: 'Applying', appearance: 'inprogress' },
  done: { words: 'Done', appearance: 'success' },
  cancelled: { words: 'Cancelled', appearance: 'default' },
}

export const handoverLabel = ({ number, leaverName }: Pick<Handover, 'number' | 'leaverName'>) =>
  `HO-${number} ${leaverName === null || leaverName === '' ? 'Unnamed account' : leaverName}`

const leaverWords = (leaverName: string | null) =>
  leaverName === null || leaverName === '' ? 'The leaver' : leaverName

export const cancelConfirmWords = (leaverName: string | null): string =>
  `Nothing has moved yet, and nothing will. The plan is kept as a record. ${leaverWords(leaverName)} can then be picked as a successor, or get a new handover.`

export const cancelBusyWords =
  'Handover is scanning, suggesting or checking this plan right now. Try again in a minute.'

export const cancelledWords = (leaverName: string | null): string =>
  `This handover was cancelled before anything moved. Its plan is kept as a record. ${leaverWords(leaverName)} can be picked as a successor, or get a new handover from All handovers.`

export const closedWords = (leaverName: string | null): string =>
  `This handover is finished and closed. ${leaverWords(leaverName)} can be picked as a successor, or get a new handover.`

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

export const pageWords =
  'The handover page in Confluence is the lasting record: who takes what, what still needs a human, and what happened. Updating it replaces only Handover’s own section, so notes people add stay.'

export const writePageWords = { first: 'Write handover page', again: 'Update handover page' }

export const openPageWords = 'Open the handover page'

export const choosePageSpaceTitle = 'Choose where handover pages go'

export const choosePageSpaceWords =
  'No Confluence space is chosen for handover pages yet. A Jira admin chooses one in Get started, under Where handover pages go. Applying works without it.'

export const pageProgressWords = (done: number, total: number): string =>
  `Writing the handover page: ${done} of ${total} steps`

export const pageBusyWords =
  'Someone else is writing this handover page right now. This carries on when they finish.'

export const pageStoppedTitle = 'The handover page was not written'

export const pageFailureWords = (code: ErrorCode): string =>
  code === 'REFUSED'
    ? 'Confluence turned the page down. It may be archived, or its space may need approval for changes. Open it in Confluence, then update it again.'
    : wordsForError(code)

export const pageFirstWords =
  'Writing the handover page first, so a record exists before anything moves. Applying starts as soon as it is written.'

export const startHelperWords = (fromRequest: boolean): string =>
  fromRequest
    ? 'Finds deactivated people too. If they already have an open handover, it is linked to this request instead.'
    : 'Finds deactivated people too. If they already have an open handover, it opens instead.'

export const panelNotAllowedTitle = 'You cannot prepare handovers yet'

export const panelNotAllowedWords =
  'People with the Prepare handovers permission, and Jira admins, can start a handover from this request or follow the one started here. A Jira admin grants the permission in Global permissions.'

export const panelNotRequestTitle = 'Handover cannot use this work item'

export const panelNotRequestWords =
  'It is not a request in a service project you can open, or it was deleted.'

export const panelFailedTitle = 'Handover could not read this request'

export const panelStartWords =
  'Start the handover for the person this request is about. It stays linked to this request, and the handover page link is added here as an internal comment once the page is written.'

export const panelStageWords: Record<HandoverStatus, string> = {
  scanning: 'Finding what they own. Nothing has moved yet.',
  preparing: 'Being prepared. Nothing has moved yet.',
  sent_back: 'Sent back to the preparer for changes. Nothing has moved yet.',
  waiting: 'Waiting for a Jira admin to approve. Nothing has moved yet.',
  applying: 'Moving items to their successors.',
  done: 'Finished.',
  cancelled: 'Cancelled before anything moved.',
}

export const panelCountsWords = (
  items: number,
  withSuccessor: number,
  preparedBy: string,
): string => `${itemsWords(items)}, ${withSuccessor} with a successor. Prepared by ${preparedBy}.`

export const openPlanWords = 'Open the plan'

export const pageNotWrittenWords = 'The page link appears here once the handover page is written.'

export const noteWords: Record<NoteState, string> = {
  added: 'The page link is on this request as an internal comment, seen only by agents.',
  not_agent:
    'The page link was not added to this request: whoever wrote the page is not an agent in this service project, and Handover never adds it as a public comment. An agent can add the link by hand.',
  not_added:
    'Handover could not add the page link to this request. An agent can add it by hand from the link above.',
}

export const panelCancelledWords = (number: number): string =>
  `HO-${number} was cancelled before anything moved. Its plan is kept as a record. Start a new handover below if someone is still leaving.`

export const linkedElsewhereTitle = 'This person already has an open handover'

export const linkedElsewhereWords = (number: number, requestKey: string | null): string =>
  requestKey === null
    ? `HO-${number} is already open for them.`
    : `HO-${number} is already open for them, linked to request ${requestKey}. Follow it there, or open the plan.`

export const refreshWords = 'Refresh'

export const preparedByWords = (preparedBy: string, people: PeopleLabels): string =>
  `Prepared by ${shownWords(preparedBy, people)}.`

export const cannotPrepareTitle = 'You cannot prepare handovers yet'

export const cannotPrepareWords =
  'Handover is for the people who prepare handovers, such as engineering managers, Scrum Masters and project managers, and for Jira admins, who approve them. Ask a Jira admin to grant you Prepare handovers in Jira’s Global permissions.'

export const preparerIntroWords =
  'You prepare: find what a leaver owns and choose who takes each item. A Jira admin checks your plan, approves it and moves the items.'

export const yourHandoversWords = 'Your handovers'

export const waitingForYouWords = 'Waiting for your approval'

export const planNotVisibleWords =
  'This is not a handover you prepare, or it no longer exists. Preparers open the handovers they started. Jira admins open every handover.'

export const hiddenItemsWords = (count: number): string =>
  `${itemsWords(count)} more ${count === 1 ? 'was' : 'were'} found by a Jira admin, and only an admin may see ${count === 1 ? 'it' : 'them'}. The approving admin chooses ${count === 1 ? 'its' : 'their'} successor.`

export const rowsNotShownWords = (count: number): string =>
  `${itemsWords(count)} here ${count === 1 ? 'is' : 'are'} not shown, because Jira or Confluence does not show ${count === 1 ? 'it' : 'them'} to you now. ${count === 1 ? 'It still counts' : 'They still count'} in the plan.`

export const sentBackTitle = 'Sent back for changes'

export const sentBackWords = (by: string, people: PeopleLabels): string =>
  `${nameWords(people[by])} sent this plan back. Make the changes, then submit it again.`

export const sendBackWords = (preparedBy: string, people: PeopleLabels): string =>
  `It goes back to ${nameWords(people[preparedBy])} to change. Nothing moves until it is submitted and approved again.`

export const sendBackHelperWords = 'Optional. Say what to change. The preparer sees it on the plan.'

export const waitingTitle = 'Waiting for approval'

export const waitingWords =
  'A Jira admin checks every item again as themselves, then approves the plan or sends it back to you with a note. It cannot be changed while it waits.'

export const applyingByAdminWords = (done: number, total: number): string =>
  `A Jira admin is moving the items: ${done} of ${total} done. You can follow it here.`

export const pageByAdminWords =
  'A Jira admin writes the handover page when they approve the plan, and keeps it current while it applies.'

export const preparersTitle = 'Who prepares handovers'

export const preparersWords =
  'People with the Prepare handovers permission start handovers, choose successors and submit plans. You approve and apply them. Grant the permission to groups in Jira’s Global permissions.'

export const globalPermissionsWords = 'Open Global permissions'

export const globalPermissionsPath = '/secure/admin/GlobalPermissions!default.jspa'

export const panelPreparedElsewhereWords = (preparedBy: string): string =>
  `Prepared by ${preparedBy}. Only they and Jira admins can open the plan.`

export const changePreparerWords =
  'The new preparer sees none of the current preparer’s finds. They scan again to see what Jira shows them, and an admin chooses successors for the rest. Pick someone who holds Prepare handovers.'

export const aiTitle = 'AI in Rovo chat'

export const aiWords =
  'Anyone can ask the Handover assistant in Rovo chat what they inherited, and preparers can ask what a leaver owns. With this on, the assistant may also start handovers, scan, choose successors and submit plans for the person chatting, with that person’s own permissions. It never approves, sends back or applies: a Jira admin does that here, and sees each change made through AI with the reason it gave.'

export const aiToggleLabel = 'Let AI help prepare handovers'

export const aiSavedWords = (allowed: boolean): string =>
  allowed
    ? 'Saved. AI may now help prepare handovers.'
    : 'Saved. AI may only answer questions about handovers.'

export const throughAiTitle = (count: number): string =>
  count === 1 ? '1 change made through AI' : `${count} changes made through AI`

export const throughAiMoreWords = (count: number, shown: number): string =>
  `Showing the latest ${shown} of ${count}.`

const aiVerbs: Record<AiChange['action'], string> = {
  start: 'started this handover',
  choose: 'chose a successor for',
  include: 'put back in the plan',
  exclude: 'left out of the plan',
  note: 'wrote a note on',
  default: 'set the default successor',
  submit: 'submitted the plan',
  send_back: 'sent the plan back',
  approve: 'approved the plan',
  move: 'moved',
  retry: 'tried again',
  check: 'checked the plan again',
  cancel: 'cancelled the handover',
  change_preparer: 'changed the preparer',
  request_note: 'added the page link to the request',
}

export const aiChangeWords = (
  { action, title, hidden, to, by }: AiChange,
  people: PeopleLabels,
): string => {
  const named = title === null ? '' : ` “${title}”`
  const what = hidden ? ' an item Jira or Confluence does not show you' : named
  const whom = to === null || action === 'start' ? '' : `: ${shownWords(to, people)}`
  return `${nameWords(people[by])} ${aiVerbs[action]}${what}${whom}.`
}

export const aiReasonWords = ({ hidden, reason }: AiChange): string => {
  if (hidden) return 'Its reason is not shown either.'
  return reason === null ? 'No reason given.' : `Reason given: “${reason}”`
}
