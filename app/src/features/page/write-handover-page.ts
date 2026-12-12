import type { LivePage } from '../../platform/atlassian/confluence/confluence-port'
import type { Handover } from '../../platform/db/handovers-port'
import { runSlice, type StepJob } from '../../platform/steps/run-slice'
import { AppError } from '../../shared/errors'
import type { Caller } from '../../shared/pipeline'
import type { Step } from '../../shared/step'
import type { HandoverRef } from '../handover/handover-ref'
import { addPageNote } from '../request/add-page-note'
import { pageContent } from './page-content'
import {
  freshPageCursor,
  pageStepKey,
  readPageCursor,
  type PageCursor,
  type PageStage,
} from './page-cursor'
import type { PagePorts } from './page-ports'
import { replaceSection, tickedIn } from './page-section'
import { placePage } from './place-page'
import { renderSection } from './render-section'

export const updateMessage = 'Updated by Handover'

const siteOf = (url: string | null) => (url === null ? null : new URL(url).origin)

const writeSection = async (ports: PagePorts, handover: Handover, page: LivePage) => {
  const content = await pageContent(ports, handover, siteOf(page.url))
  const section = renderSection(content, tickedIn(page.storageBody))
  await ports.confluence.writePageBody(
    page,
    replaceSection(page.storageBody, section),
    updateMessage,
  )
}

// A 409 means someone saved the page meanwhile. Their version is read and Handover's section
// written into it once more; a second clash is reported.
const writeKeepingTheirs = async (ports: PagePorts, handover: Handover, page: LivePage) => {
  try {
    await writeSection(ports, handover, page)
  } catch (error) {
    if (!(error instanceof AppError) || error.code !== 'CONFLICT') throw error
    await writeSection(ports, handover, await ports.confluence.readPage(page.id))
  }
}

export const pageJob = (
  ports: PagePorts,
  handover: Handover,
  caller: Caller,
): StepJob<PageCursor> => ({
  key: pageStepKey(handover.id),
  begin: (saved) =>
    Promise.resolve(
      (saved?.done === true ? undefined : readPageCursor(saved?.cursor)) ?? freshPageCursor(),
    ),
  slice: async (cursor, hasTime) => {
    const page = await placePage(ports, handover, caller)
    const noting = handover.requestKey !== null
    const at = (stage: PageStage, done: number, finished: boolean) => ({
      cursor: { version: 1, stage } satisfies PageCursor,
      done,
      total: noting ? 3 : 2,
      finished,
    })
    if (cursor.stage === 'place' && !hasTime()) return at('write', 1, false)
    if (cursor.stage !== 'note') {
      await writeKeepingTheirs(ports, handover, page)
      if (!noting) return at('write', 2, true)
      if (!hasTime()) return at('note', 2, false)
    }
    const saved = await ports.handovers.pageOf(handover.id)
    await addPageNote(ports, handover, caller, saved?.url ?? null)
    return at('note', 3, true)
  },
})

export const writeHandoverPage = async (
  ports: PagePorts,
  caller: Caller,
  { handoverId }: HandoverRef,
): Promise<Step> => {
  const handover = await ports.handovers.get(handoverId)
  if (!handover) throw new AppError('NOT_VISIBLE')
  if (handover.status === 'scanning' || handover.status === 'cancelled') {
    throw new AppError('INVALID_INPUT')
  }
  return runSlice(ports, pageJob(ports, handover, caller))
}
