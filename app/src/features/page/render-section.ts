import type { ItemType, StoredItem } from '../../platform/db/items-port'
import { cannotMove } from '../../shared/cannot-move'
import { checklistLimit, type PageContent } from './page-content'
import { taskKey, wrapSection } from './page-section'
import {
  administrationLink,
  alsoBelowWords,
  checklistHeading,
  checklistIntroWords,
  forWords,
  isNotMoved,
  itemsWords,
  kindNouns,
  logKeptWords,
  logWords,
  moreChecklistWords,
  moreItemsWords,
  nobodyChosenWords,
  noteWords,
  nothingLoggedWords,
  notMovedWords,
  outcomeWords,
  peopleRangeWords,
  resultLogHeading,
  sectionNoteWords,
  statusWords,
  updatedWords,
  usesAdministration,
  whereWords,
  whoTakesWhatContinuedHeading,
  whoTakesWhatHeading,
} from './page-words'
import { escaped, mention, plainLink, smartLink } from './storage'
import type { SuccessorPart } from './successor-parts'

type Context = StoredItem['context']

const place = (context: Context, key: string, fallback: string) => String(context[key] ?? fallback)

const neutralText: Record<ItemType, (item: StoredItem) => string> = {
  work_item: ({ context, refId }) => place(context, 'key', refId),
  approval: ({ context, refId }) => place(context, 'key', refId),
  request: ({ context, refId }) => place(context, 'key', refId),
  project_lead: ({ context, refId }) => place(context, 'projectKey', refId),
  blocked_project: ({ context, refId }) => place(context, 'projectKey', refId),
  component_lead: ({ context, refId }) =>
    `Open component ${refId} in project ${place(context, 'projectKey', '(see Jira)')}`,
  release_driver: ({ context, refId }) =>
    `release ${refId} in ${place(context, 'projectKey', 'its project')}`,
  filter: ({ refId }) => `Open saved filter ${refId} in Jira`,
  dashboard: ({ refId }) => `Open dashboard ${refId} in Jira`,
  page: ({ refId }) => `page ${refId}`,
  blogpost: ({ refId }) => `blog post ${refId}`,
  whiteboard: ({ refId }) => `whiteboard ${refId}`,
  database: ({ refId }) => `database ${refId}`,
  folder: ({ refId }) => `folder ${refId}`,
  smart_link: ({ refId }) => `smart link ${refId}`,
  space_owner: ({ context, refId }) => `space ${place(context, 'spaceKey', refId)}`,
  blocked_space: ({ context, refId }) => `space ${place(context, 'spaceKey', refId)}`,
}

const confluenceContent: ReadonlySet<ItemType> = new Set<ItemType>([
  'page',
  'blogpost',
  'whiteboard',
  'database',
  'folder',
  'smart_link',
])

const smartLinked: ReadonlySet<ItemType> = new Set<ItemType>([
  ...confluenceContent,
  'work_item',
  'approval',
  'request',
  'dashboard',
])

const pathOf = ({ url, itemType, refId }: StoredItem): string | null => {
  if (url !== null) return url
  return confluenceContent.has(itemType)
    ? `/wiki/pages/viewpage.action?pageId=${encodeURIComponent(refId)}`
    : null
}

const itemLink = (item: StoredItem, siteUrl: string | null): string => {
  const path = pathOf(item)
  const text = neutralText[item.itemType](item)
  if (path === null) return escaped(text)
  const href = /^https?:\/\//.test(path) ? path : siteUrl === null ? null : `${siteUrl}${path}`
  if (href === null) return plainLink(path, text)
  return smartLinked.has(item.itemType) ? smartLink(href) : plainLink(href, text)
}

const noteOf = ({ note }: StoredItem) =>
  note === null || note.trim() === '' ? '' : `<br />${noteWords} ${escaped(note)}`

const paragraph = (inner: string) => `<p>${inner}</p>`

const summary = ({ handover, states, progress, approvedBy, writtenAt }: PageContent) =>
  [
    paragraph(`<strong>${escaped(statusWords(handover.status, states, progress))}</strong>`),
    paragraph(
      [
        `Leaving: ${mention(handover.leaverAccountId)}.`,
        `Prepared by ${mention(handover.preparedBy)}.`,
        ...(approvedBy === null ? [] : [`Approved by ${mention(approvedBy)}.`]),
      ].join(' '),
    ),
    paragraph(`<em>${escaped(`${updatedWords(writtenAt)} ${sectionNoteWords}`)}</em>`),
  ].join('')

const successorItem = (item: StoredItem, siteUrl: string | null) => {
  const outcome = outcomeWords[item.status]
  return `<li>${escaped(kindNouns[item.itemType])}: ${itemLink(item, siteUrl)}${outcome === null ? '' : ` · ${escaped(outcome)}`}${noteOf(item)}</li>`
}

const successorPart = ({ accountId, count, items }: SuccessorPart, siteUrl: string | null) =>
  [
    `<h3>${forWords} ${mention(accountId)}</h3>`,
    paragraph(escaped(itemsWords(count))),
    `<ul>${items.map((item) => successorItem(item, siteUrl)).join('')}</ul>`,
    count > items.length ? paragraph(escaped(moreItemsWords(count - items.length))) : '',
  ].join('')

const whoTakesWhat = ({ successors, successorTotal, siteUrl }: PageContent) =>
  [
    `<h2>${whoTakesWhatHeading}</h2>`,
    successorTotal > successors.length
      ? paragraph(escaped(alsoBelowWords(successors.length, successorTotal)))
      : '',
    successors.length === 0
      ? paragraph(escaped(nobodyChosenWords))
      : successors.map((part) => successorPart(part, siteUrl)).join(''),
  ].join('')

const checklistItemBody = (item: StoredItem, siteUrl: string | null) =>
  [
    `${escaped(kindNouns[item.itemType])}: ${itemLink(item, siteUrl)}.`,
    isNotMoved(item.status) ? escaped(notMovedWords[item.status]) : '',
    escaped(whereWords[item.itemType]),
    usesAdministration(item.itemType)
      ? `${plainLink(administrationLink.href, administrationLink.text)}.`
      : '',
    item.successor === null ? '' : `${forWords} ${mention(item.successor)}.`,
  ]
    .filter((part) => part !== '')
    .join(' ') + noteOf(item)

const task = (id: number, body: string, ticked: Set<string>) =>
  [
    '<ac:task>',
    `<ac:task-id>${id}</ac:task-id>`,
    `<ac:task-status>${ticked.has(taskKey(body)) ? 'complete' : 'incomplete'}</ac:task-status>`,
    `<ac:task-body>${body}</ac:task-body>`,
    '</ac:task>',
  ].join('')

const checklist = ({ checklist: items, siteUrl }: PageContent, ticked: Set<string>) => {
  const bodies = [
    ...items.map((item) => checklistItemBody(item, siteUrl)),
    ...cannotMove.map(
      ({ what, why, where }) => `<strong>${escaped(what)}</strong>. ${escaped(`${why} ${where}`)}`,
    ),
  ]
  return [
    `<h2>${checklistHeading}</h2>`,
    paragraph(escaped(checklistIntroWords)),
    `<ac:task-list>${bodies.map((body, index) => task(index + 1, body, ticked)).join('')}</ac:task-list>`,
    items.length >= checklistLimit ? paragraph(escaped(moreChecklistWords)) : '',
  ].join('')
}

const resultLog = ({ log }: PageContent) =>
  [
    `<h2>${resultLogHeading}</h2>`,
    log.length === 0
      ? paragraph(escaped(nothingLoggedWords))
      : `<table><tbody><tr><th>What happened</th><th>Count</th></tr>${log
          .map((row) => `<tr><td>${escaped(logWords(row))}</td><td>${row.count}</td></tr>`)
          .join('')}</tbody></table>`,
    paragraph(escaped(logKeptWords)),
  ].join('')

export type LaterSuccessors = {
  number: number
  parts: SuccessorPart[]
  from: number
  total: number
  siteUrl: string | null
}

export const renderLaterSection = ({ number, parts, from, total, siteUrl }: LaterSuccessors) =>
  wrapSection(
    [
      `<h2>${whoTakesWhatContinuedHeading}</h2>`,
      paragraph(
        `<em>${escaped(`${peopleRangeWords(from, from + parts.length - 1, total)} ${sectionNoteWords}`)}</em>`,
      ),
      parts.map((part) => successorPart(part, siteUrl)).join(''),
    ].join(''),
    number,
  )

export const renderSection = (content: PageContent, ticked: Set<string>): string =>
  wrapSection(
    [summary(content), whoTakesWhat(content), checklist(content, ticked), resultLog(content)].join(
      '',
    ),
  )
