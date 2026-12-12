import type { LivePage } from '../../platform/atlassian/confluence/confluence-port'
import type { Handover } from '../../platform/db/handovers-port'
import { AppError } from '../../shared/errors'
import type { Caller } from '../../shared/pipeline'
import { readPageSpace } from '../settings/page-space'
import type { PagePorts } from './page-ports'
import { wrapSection } from './page-section'
import { pageTitle } from './page-words'
import { escaped } from './storage'

export const handoverProperty = 'handover'

export const notesHeading = 'Notes from the team'

const startingBody = wrapSection(`<p>${escaped('Handover is writing this section.')}</p>`)

const notesPart = `<h2>${notesHeading}</h2><p>${escaped(
  'Add anything the successors should know here. Handover never changes what is outside its own section.',
)}</p>`

const isGone = (status: string) => status === 'trashed' || status === 'deleted'

// Confluence answers 404 for a page this admin cannot see as well as for a deleted one.
const readIfVisible = async (ports: PagePorts, pageId: string): Promise<LivePage | undefined> => {
  try {
    const page = await ports.confluence.readPage(pageId)
    return isGone(page.status) ? undefined : page
  } catch (error) {
    if (error instanceof AppError && error.code === 'NOT_VISIBLE') return undefined
    throw error
  }
}

const isFor = (property: unknown, handover: Handover) =>
  (property as { handoverId?: unknown } | undefined)?.handoverId === handover.id

// A create whose answer was lost leaves a page with the title but no property yet. It is
// taken as this handover's page only when the caller owns it, so nobody else's page is reused.
const foundAgain = async (
  ports: PagePorts,
  handover: Handover,
  caller: Caller,
  spaceId: string,
): Promise<LivePage | undefined> => {
  for (const { id } of await ports.confluence.findPages(spaceId, pageTitle(handover))) {
    const property = await ports.confluence.readPageProperty(id, handoverProperty)
    if (isFor(property, handover)) return readIfVisible(ports, id)
    if (property !== undefined) continue
    const page = await readIfVisible(ports, id)
    if (page?.ownerId === caller.accountId) {
      await ports.confluence.addPageProperty(id, handoverProperty, { handoverId: handover.id })
      return page
    }
  }
  return undefined
}

const created = async (ports: PagePorts, handover: Handover, spaceId: string) => {
  const page = await ports.confluence.createPage({
    spaceId,
    title: pageTitle(handover),
    storageBody: `${startingBody}${notesPart}`,
  })
  await ports.confluence.addPageProperty(page.id, handoverProperty, { handoverId: handover.id })
  return ports.confluence.readPage(page.id)
}

const newPlace = async (ports: PagePorts, handover: Handover, caller: Caller) => {
  const space = await readPageSpace(ports.settings)
  if (!space) throw new AppError('NO_PAGE_SPACE')
  return (
    (await foundAgain(ports, handover, caller, space.id)) ??
    (await created(ports, handover, space.id))
  )
}

export const placePage = async (
  ports: PagePorts,
  handover: Handover,
  caller: Caller,
): Promise<LivePage> => {
  const saved = await ports.handovers.pageOf(handover.id)
  const page =
    (saved && (await readIfVisible(ports, saved.pageId))) ??
    (await newPlace(ports, handover, caller))
  if (page.status === 'archived') throw new AppError('REFUSED')
  await ports.handovers.savePage(handover.id, {
    pageId: page.id,
    url: page.url ?? (saved?.pageId === page.id ? saved.url : null),
    spaceId: page.spaceId,
  })
  return page
}
