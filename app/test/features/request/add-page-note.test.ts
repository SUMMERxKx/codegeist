import { describe, expect, test } from 'vitest'
import { writeHandoverPage } from '../../../src/features/page/write-handover-page'
import { addPageNote, pageNoteText } from '../../../src/features/request/add-page-note'
import { AppError } from '../../../src/shared/errors'
import type { DevSite } from '../../fakes/dev-site'
import { approver, preparedSite, type ApplySite } from '../apply/apply-site'
import { lastOf, untilSettled } from '../sample/sample-site'

const request = 'ITH-5'
const space = { id: '98305', key: 'IT', name: 'IT Operations' }
const earlierComment = 'Laptop to be collected on the last day.'

const fromRequest = async (): Promise<ApplySite> => {
  const prepared = await preparedSite()
  prepared.site.settings.state['setting:page-space'] = space
  prepared.site.confluence.state.me = approver.accountId
  await prepared.site.handovers.linkRequest(prepared.ref.handoverId, request)
  return prepared
}

const write = ({ site, ref }: ApplySite) =>
  untilSettled(() => writeHandoverPage(site, approver, ref))

const pageUrl = async ({ site, ref }: ApplySite) =>
  String((await site.handovers.pageOf(ref.handoverId))?.url)

const commentsOn = (site: DevSite) => site.jsm.state.comments[request] ?? []

const pageBody = (site: DevSite) =>
  site.confluence.state.pages.find(({ title }) => title.startsWith('Handover HO-'))?.body ?? ''

const noteLog = (site: DevSite) =>
  site.actionLog.state.entries
    .filter(({ action }) => action === 'request_note')
    .map(({ result, detail, actor }) => ({ result, detail, actor }))

describe('the page link on the request', () => {
  test('writing the page adds one internal comment with its link to the request it came from', async () => {
    const prepared = await fromRequest()

    expect(lastOf(await write(prepared))).toEqual({ state: 'done', done: 3, total: 3 })

    const url = await pageUrl(prepared)
    expect(commentsOn(prepared.site)).toEqual([
      { body: earlierComment, public: false },
      { body: pageNoteText(1, url), public: false },
    ])
    expect(pageNoteText(1, url)).toContain(`HO-1 is in Confluence: ${url}`)
    expect(noteLog(prepared.site)).toMatchObject([{ result: 'ok', actor: approver.accountId }])
    expect(noteLog(prepared.site)[0]?.detail).toMatch(/^[a-f0-9]{64}$/)
  })

  test('updating the page again and again never adds a second comment', async () => {
    const prepared = await fromRequest()

    await write(prepared)
    await write(prepared)
    await write(prepared)

    const url = await pageUrl(prepared)
    expect(commentsOn(prepared.site).filter(({ body }) => body.includes(url))).toHaveLength(1)
    expect(noteLog(prepared.site)).toHaveLength(1)
    expect(pageBody(prepared.site)).toContain(
      'Page link added to the request as an internal comment',
    )
  })

  test('a page written again as a new page gets a comment with its new link', async () => {
    const prepared = await fromRequest()
    await write(prepared)
    const first = await pageUrl(prepared)
    prepared.site.confluence.state.pages = prepared.site.confluence.state.pages.filter(
      ({ title }) => !title.startsWith('Handover HO-'),
    )

    await write(prepared)

    const second = await pageUrl(prepared)
    expect(second).not.toBe(first)
    expect(commentsOn(prepared.site).map(({ body }) => body)).toEqual([
      earlierComment,
      pageNoteText(1, first),
      pageNoteText(1, second),
    ])
    const logged = noteLog(prepared.site)
    expect(logged).toHaveLength(2)
    expect(logged[0]?.detail).not.toBe(logged[1]?.detail)
  })

  test('a handover not started from a request writes the page and comments nowhere', async () => {
    const plain = await preparedSite()
    plain.site.settings.state['setting:page-space'] = space

    expect(lastOf(await write(plain))).toEqual({ state: 'done', done: 2, total: 2 })

    expect(commentsOn(plain.site)).toEqual([{ body: earlierComment, public: false }])
    expect(noteLog(plain.site)).toEqual([])
  })

  test('someone who is not an agent on the request adds no comment at all, and it is logged', async () => {
    const prepared = await fromRequest()
    prepared.site.jira.state.agentIn = []

    expect(lastOf(await write(prepared))).toEqual({ state: 'done', done: 3, total: 3 })

    expect(commentsOn(prepared.site)).toEqual([{ body: earlierComment, public: false }])
    expect(noteLog(prepared.site)).toEqual([
      { result: 'not_allowed', detail: null, actor: approver.accountId },
    ])
    await write(prepared)
    expect(pageBody(prepared.site)).toContain('Page link not added to the request')
  })

  test('a request deleted since the start leaves the page written, with no comment and why', async () => {
    const prepared = await fromRequest()
    prepared.site.jira.state.workItems = prepared.site.jira.state.workItems.filter(
      ({ key }) => key !== request,
    )

    expect(lastOf(await write(prepared))).toEqual({ state: 'done', done: 3, total: 3 })

    expect(noteLog(prepared.site)).toEqual([
      { result: 'not_visible', detail: 'NOT_VISIBLE', actor: approver.accountId },
    ])
  })

  test('Jira turning the comment down is logged and never tried again as public', async () => {
    const prepared = await fromRequest()
    prepared.site.jsm.failNext('addInternalComment', 'refused')

    expect(lastOf(await write(prepared))).toEqual({ state: 'done', done: 3, total: 3 })

    expect(commentsOn(prepared.site)).toEqual([{ body: earlierComment, public: false }])
    expect(noteLog(prepared.site)).toEqual([
      { result: 'failed', detail: 'REFUSED', actor: approver.accountId },
    ])
  })

  test('comments hidden from the caller are logged as not allowed', async () => {
    const prepared = await fromRequest()
    prepared.site.jsm.failNext('listInternalComments', 'not-allowed')

    await write(prepared)

    expect(noteLog(prepared.site)).toEqual([
      { result: 'not_allowed', detail: 'NOT_ALLOWED', actor: approver.accountId },
    ])
  })

  test('a rate limit on the comment pauses, and carrying on adds it once', async () => {
    const prepared = await fromRequest()
    prepared.site.jsm.failNext('listInternalComments', 'rate-limited')

    expect(lastOf(await write(prepared))).toMatchObject({ state: 'paused' })
    expect(lastOf(await write(prepared))).toEqual({ state: 'done', done: 3, total: 3 })

    expect(commentsOn(prepared.site)).toHaveLength(2)
    expect(noteLog(prepared.site)).toHaveLength(1)
  })

  test('a comment added whose answer was lost is found again, not added twice', async () => {
    const prepared = await fromRequest()
    const { jsm } = prepared.site
    const addAndLoseTheAnswer = jsm.addInternalComment
    jsm.addInternalComment = async (key, body) => {
      await addAndLoseTheAnswer(key, body)
      throw new AppError('RATE_LIMITED', 30)
    }

    expect(lastOf(await write(prepared))).toMatchObject({ state: 'paused' })
    jsm.addInternalComment = addAndLoseTheAnswer
    expect(lastOf(await write(prepared))).toEqual({ state: 'done', done: 3, total: 3 })

    expect(commentsOn(prepared.site)).toHaveLength(2)
    expect(noteLog(prepared.site)).toMatchObject([{ result: 'ok', actor: approver.accountId }])
    await write(prepared)
    expect(noteLog(prepared.site)).toHaveLength(1)
  })

  test('a slice out of time after writing the page adds the comment on the next one', async () => {
    const prepared = await fromRequest()
    prepared.site.clock.tickMs = 9_000

    expect(await write(prepared)).toEqual([
      { state: 'running', done: 1, total: 3 },
      { state: 'running', done: 2, total: 3 },
      { state: 'done', done: 3, total: 3 },
    ])
    expect(commentsOn(prepared.site)).toHaveLength(2)
  })

  test('an answer Handover does not know stops the write as failed', async () => {
    const prepared = await fromRequest()
    const { jira } = prepared.site
    jira.hasPermissionOn = () => Promise.reject(new AppError('UNKNOWN'))

    expect(lastOf(await write(prepared))).toEqual({ state: 'failed', code: 'UNKNOWN' })
    expect(commentsOn(prepared.site)).toHaveLength(1)
  })

  test('a failure that is not an answer from Jira is never swallowed', async () => {
    const prepared = await fromRequest()
    const handover = await prepared.site.handovers.get(prepared.ref.handoverId)
    if (!handover) throw new Error('No handover')
    prepared.site.jsm.listInternalComments = () => Promise.reject(new TypeError('broken'))

    await expect(addPageNote(prepared.site, handover, approver, 'https://x/p')).rejects.toThrow(
      'broken',
    )
    expect(noteLog(prepared.site)).toEqual([])
  })

  test('without a page link there is nothing to add', async () => {
    const prepared = await fromRequest()
    const handover = await prepared.site.handovers.get(prepared.ref.handoverId)
    if (!handover) throw new Error('No handover')

    await addPageNote(prepared.site, handover, approver, null)

    expect(commentsOn(prepared.site)).toHaveLength(1)
    expect(noteLog(prepared.site)).toEqual([])
  })
})
