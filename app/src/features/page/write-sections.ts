import { createHash } from 'node:crypto'
import type { LivePage } from '../../platform/atlassian/confluence/confluence-port'
import type { Handover } from '../../platform/db/handovers-port'
import type { SuccessorCount } from '../../platform/db/items-port'
import { AppError } from '../../shared/errors'
import { everySuccessor } from './every-successor'
import { pageContent } from './page-content'
import type { WrittenSections } from './page-cursor'
import type { PagePorts } from './page-ports'
import { dropSectionsAfter, putSection, tickedIn } from './page-section'
import { renderLaterSection, renderSection } from './render-section'
import { successorParts } from './successor-parts'

export const updateMessage = 'Updated by Handover'

export const peoplePerSection = 50

export type SectionsWritten = { written: WrittenSections; later: number; finished: boolean }

type LaterSection = { number: number; storage: string }

const siteOf = (url: string | null) => (url === null ? null : new URL(url).origin)

const inSections = (people: SuccessorCount[]): SuccessorCount[][] =>
  Array.from({ length: Math.ceil(people.length / peoplePerSection) }, (_, index) =>
    people.slice(index * peoplePerSection, (index + 1) * peoplePerSection),
  )

// Every change to a plan and every move writes a log row, so the count and the people together
// tell whether sections written in an earlier slice still describe this plan.
const planWritten = async (ports: PagePorts, handover: Handover, people: SuccessorCount[]) =>
  createHash('sha256')
    .update(JSON.stringify([handover.status, await ports.actionLog.count(handover.id), people]))
    .digest('hex')

// A 409 means someone saved the page meanwhile. Their version is read and Handover's sections
// written into it once more; a second clash is reported.
const writeKeepingTheirs = async (
  { confluence }: PagePorts,
  page: LivePage,
  change: (body: string) => string,
) => {
  const write = (live: LivePage) =>
    confluence.writePageBody(live, change(live.storageBody), updateMessage)
  try {
    await write(page)
  } catch (error) {
    if (!(error instanceof AppError) || error.code !== 'CONFLICT') throw error
    await write(await confluence.readPage(page.id))
  }
}

// The sections after the first go on the page before it, so the first one never points at people
// who are not there yet.
export const writeSections = async (
  ports: PagePorts,
  handover: Handover,
  page: LivePage,
  earlier: WrittenSections | null,
  hasTime: () => boolean,
): Promise<SectionsWritten> => {
  const people = await everySuccessor(ports.items, handover.id)
  const [first = [], ...later] = inSections(people)
  const plan = await planWritten(ports, handover, people)
  const kept = earlier?.pageId === page.id && earlier.plan === plan ? earlier.count : 0
  const siteUrl = siteOf(page.url)

  const ready: LaterSection[] = []
  for (const [index, group] of later.entries()) {
    if (index < kept) continue
    if (ready.length > 0 && !hasTime()) break
    const parts = await successorParts(ports.items, handover.id, group)
    const from = (index + 1) * peoplePerSection + 1
    ready.push({
      number: index + 2,
      storage: renderLaterSection({
        number: index + 2,
        parts,
        from,
        total: people.length,
        siteUrl,
      }),
    })
  }

  const count = kept + ready.length
  const finished = count === later.length && (ready.length === 0 || hasTime())
  const content = finished
    ? await pageContent(ports, handover, siteUrl, { first, total: people.length })
    : undefined
  await writeKeepingTheirs(ports, page, (body) => {
    const withLater = ready.reduce(
      (changed, { number, storage }) => putSection(changed, number, storage),
      body,
    )
    return content === undefined
      ? withLater
      : dropSectionsAfter(
          putSection(withLater, 1, renderSection(content, tickedIn(body))),
          later.length + 1,
        )
  })
  return { written: { pageId: page.id, plan, count }, later: later.length, finished }
}
