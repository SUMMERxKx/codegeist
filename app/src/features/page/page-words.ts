import type { Handover, HandoverStatus } from '../../platform/db/handovers-port'
import type { ItemStatus, ItemType } from '../../platform/db/items-port'
import type { LogTally } from '../../platform/db/action-log-port'
import type { Progress } from '../apply/apply-progress'
import type { StateCounts } from '../handover/item-state'

export const pageTitle = ({ number, leaverName }: Pick<Handover, 'number' | 'leaverName'>) =>
  leaverName === null || leaverName === ''
    ? `Handover HO-${number}`
    : `Handover HO-${number}: ${leaverName}`

const plural = (count: number, one: string, many: string) =>
  count === 1 ? `1 ${one}` : `${count} ${many}`

export const itemsWords = (count: number): string => plural(count, 'item', 'items')

export const kindNouns: Record<ItemType, string> = {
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

const checklistTotal = (states: StateCounts) => states.by_hand + states.gone + states.not_allowed

export const statusWords = (
  status: HandoverStatus,
  states: StateCounts,
  { done, total }: Progress,
): string => {
  const lines: Record<HandoverStatus, () => string> = {
    scanning: () => 'Finding what they own. Nothing has moved yet.',
    preparing: () => 'Being prepared. Nothing has moved yet.',
    sent_back: () => 'Sent back to the preparer for changes. Nothing has moved yet.',
    waiting: () => 'Waiting for a Jira admin to approve. Nothing has moved yet.',
    applying: () => `Applying: ${done} of ${total} done.`,
    cancelled: () => 'Cancelled. Nothing was moved.',
    done: () =>
      `Done: ${states.moved} moved, ${checklistTotal(states)} on the checklist, ${states.changed} skipped, ${states.failed} not moved.`,
  }
  return lines[status]()
}

export const sectionNoteWords =
  'Handover replaces this section each time the page is updated. Anything added outside it is kept.'

export const updatedWords = (at: number): string =>
  `Written by Handover. Last updated ${new Date(at).toISOString().slice(0, 16).replace('T', ' ')} UTC.`

export const whoTakesWhatHeading = 'Who takes what'

export const whoTakesWhatContinuedHeading = 'Who takes what, continued'

export const alsoBelowWords = (shown: number, total: number): string =>
  `${total} people take items. The first ${shown} are here, and the rest follow below the result log.`

export const peopleRangeWords = (from: number, to: number, total: number): string =>
  `${from === to ? `Person ${from}` : `People ${from} to ${to}`} of ${total}.`

export const nobodyChosenWords = 'No successor has been chosen yet.'

export const moreItemsWords = (more: number): string =>
  `And ${itemsWords(more)} more, listed on this handover's plan in Handover.`

export const checklistHeading = 'Still needs a human'

export const checklistIntroWords =
  'Handover could not move these. Tick each one when it is done: ticks are kept when the page is updated.'

export const moreChecklistWords =
  'More rows are on this handover’s plan in Handover, in each product’s tab.'

export const resultLogHeading = 'Result log'

export const nothingLoggedWords = 'Nothing has been changed yet.'

export const logKeptWords =
  'Handover keeps each change, with who made it, for as long as the handover is kept. Jira and Confluence keep their own history of each item.'

export const administrationLink = {
  href: 'https://admin.atlassian.com',
  text: 'Atlassian Administration',
}

export const whereWords: Record<ItemType, string> = {
  work_item: 'Change the assignee in the work item.',
  project_lead: 'Change the lead in the project’s settings, under Details.',
  component_lead: 'Change the lead in the project’s settings, under Components.',
  filter: 'Change the owner from the Filters page.',
  dashboard: 'Change the owner from the Dashboards page.',
  page: 'Change the owner from the page’s details.',
  release_driver: 'The successor sets themselves as driver on the project’s Releases page.',
  blocked_project:
    'A data security policy blocks apps from this project, so Handover could not search it. A Jira admin checks it by hand. Policies are in',
  blogpost:
    'Blog posts have no owner change. Copy what is still needed, or ask the successor to keep it current.',
  whiteboard: 'Change its owner in Confluence, from the whiteboard’s details.',
  database: 'Change its owner in Confluence, from the database’s details.',
  folder: 'Change its owner in Confluence, from the folder’s details.',
  smart_link: 'Change its owner in Confluence, from the smart link’s details.',
  space_owner:
    'Change the owner in Space settings. If the leaver is the space’s only admin, a Confluence admin recovers its permissions first.',
  blocked_space:
    'A data security policy blocks apps from this space, so Handover could not search it. A Confluence admin checks it by hand. Policies are in',
  approval: 'Answer or reassign the approval on the request. Do this before the last day.',
  request: 'Reassign or close the request.',
}

export const usesAdministration = (itemType: ItemType): boolean =>
  itemType === 'blocked_project' || itemType === 'blocked_space'

type NotMoved = Extract<ItemStatus, 'not_visible' | 'archived' | 'not_allowed' | 'failed'>

export const notMovedWords: Record<NotMoved, string> = {
  not_visible: 'Not moved: the admin applying could not see it.',
  archived: 'Not moved: it is archived.',
  not_allowed: 'Not moved: the admin applying may not change it.',
  failed: 'Not moved: Atlassian turned the change down.',
}

export const isNotMoved = (status: ItemStatus): status is NotMoved =>
  Object.hasOwn(notMovedWords, status)

export const forWords = 'For'

export const noteWords = 'Note:'

const notMovedYet = 'not moved: see Still needs a human'

export const outcomeWords: Record<ItemStatus, string | null> = {
  planned: null,
  applied: 'moved',
  changed: 'left alone: someone else owns it now',
  not_visible: notMovedYet,
  archived: notMovedYet,
  not_allowed: notMovedYet,
  failed: notMovedYet,
}

const moveWords: Record<LogTally['result'], string> = {
  ok: 'Moved',
  planned: 'Not moved yet',
  applied: 'Moved',
  changed: 'Skipped: someone else owned it',
  not_visible: 'Not moved: not visible',
  archived: 'Not moved: archived',
  not_allowed: 'Not moved: not allowed',
  failed: 'Not moved: turned down',
}

const actionWords: Record<Exclude<LogTally['action'], 'move'>, string> = {
  start: 'Handover started',
  choose: 'Successor chosen by a person',
  include: 'Put back in the plan',
  exclude: 'Left out of the plan',
  note: 'Note written',
  default: 'Default successor set',
  submit: 'Submitted for approval',
  send_back: 'Sent back to the preparer',
  approve: 'Approved',
  retry: 'Items not moved tried again',
  check: 'Checked again by an admin',
  cancel: 'Cancelled',
  change_preparer: 'Preparer changed by an admin',
  request_note: 'Page link added to the request as an internal comment',
}

const noteNotAddedWords = 'Page link not added to the request'

export const logWords = ({ action, result }: LogTally): string => {
  if (action === 'move') return moveWords[result]
  if (action === 'request_note' && result !== 'ok') return noteNotAddedWords
  return actionWords[action]
}
