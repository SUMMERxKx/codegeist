import { createHash } from 'node:crypto'
import type { Handover } from '../../platform/db/handovers-port'
import type { LogResult } from '../../platform/db/action-log-port'
import { AppError, type ErrorCode } from '../../shared/errors'
import type { Caller } from '../../shared/pipeline'
import type { PagePorts } from '../page/page-ports'

export type NotePorts = Pick<PagePorts, 'jira' | 'jsm' | 'actionLog'>

export const pageNoteText = (number: number, pageUrl: string): string =>
  `The handover page for HO-${number} is in Confluence: ${pageUrl}\n\nIt says who takes each item the leaver owned and what still needs a person. Handover keeps it current until the handover is finished.`

const notAddedFor: Partial<Record<ErrorCode, LogResult>> = {
  NOT_VISIBLE: 'not_visible',
  NOT_ALLOWED: 'not_allowed',
  REFUSED: 'failed',
}

const log = (
  ports: NotePorts,
  handover: Handover,
  caller: Caller,
  result: LogResult,
  detail: string | null,
) =>
  ports.actionLog.add({
    handoverId: handover.id,
    itemId: null,
    actor: caller.accountId,
    action: 'request_note',
    result,
    from: null,
    to: null,
    detail,
  })

// Jira refuses an internal comment from anyone who is not an agent, and the only other kind is
// public, seen by the customer. So a non-agent is recorded, never answered with a public comment.
const addOnce = async (ports: NotePorts, handover: Handover, caller: Caller, pageUrl: string) => {
  const requestKey = String(handover.requestKey)
  if (!(await ports.jira.hasPermissionOn(requestKey, 'SERVICEDESK_AGENT'))) {
    await log(ports, handover, caller, 'not_allowed', null)
    return
  }
  const comments = await ports.jsm.listInternalComments(requestKey)
  const pageFingerprint = createHash('sha256').update(pageUrl).digest('hex')
  if (comments.some((body) => body.includes(pageUrl))) {
    const latest = await ports.actionLog.latest(handover.id, 'request_note')
    if (latest?.result !== 'ok' || latest.detail !== pageFingerprint) {
      await log(ports, handover, caller, 'ok', pageFingerprint)
    }
    return
  }
  await ports.jsm.addInternalComment(requestKey, pageNoteText(handover.number, pageUrl))
  await log(ports, handover, caller, 'ok', pageFingerprint)
}

export const addPageNote = async (
  ports: NotePorts,
  handover: Handover,
  caller: Caller,
  pageUrl: string | null,
): Promise<void> => {
  if (handover.requestKey === null || pageUrl === null) return
  try {
    await addOnce(ports, handover, caller, pageUrl)
  } catch (error) {
    if (!(error instanceof AppError)) throw error
    const result = notAddedFor[error.code]
    if (result === undefined) throw error
    await log(ports, handover, caller, result, error.code)
  }
}
