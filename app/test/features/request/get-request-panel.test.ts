import type { Caller } from '../../../src/shared/pipeline'
import { describe, expect, test } from 'vitest'
import { startHandover } from '../../../src/features/handover/start-handover'
import { writeHandoverPage } from '../../../src/features/page/write-handover-page'
import { getRequestPanel } from '../../../src/features/request/get-request-panel'
import { cancelHandover } from '../../../src/features/review/cancel-handover'
import { devSite, siteAdmin } from '../../fakes/dev-site'
import { fakeSiteUrl } from '../../fakes/fake-confluence'
import {
  ana,
  applied,
  approver,
  preparedSite,
  readyToApply,
  tom,
  type ApplySite,
} from '../apply/apply-site'
import { untilSettled } from '../sample/sample-site'

const request = { requestKey: 'ITH-5' }
const space = { id: '98305', key: 'IT', name: 'IT Operations' }

const linked = async (): Promise<ApplySite> => {
  const prepared = await preparedSite()
  prepared.site.settings.state['setting:page-space'] = space
  prepared.site.confluence.state.me = approver.accountId
  await prepared.site.handovers.linkRequest(prepared.ref.handoverId, request.requestKey)
  return prepared
}

const pageWritten = ({ site, ref }: ApplySite) =>
  untilSettled(() => writeHandoverPage(site, approver, ref))

describe('the request panel', () => {
  test('a request with no handover yet answers its key and no handover', async () => {
    const site = await devSite()

    await expect(getRequestPanel(site, approver, request)).resolves.toEqual({
      requestKey: 'ITH-5',
      handover: null,
    })
  })

  test('a handover started from the request shows its leaver with an email, its stage and who prepares it', async () => {
    const site = await devSite()
    const { handoverId } = await startHandover(site, siteAdmin, {
      leaverAccountId: ana,
      requestKey: 'ITH-5',
    })

    await expect(getRequestPanel(site, approver, request)).resolves.toEqual({
      requestKey: 'ITH-5',
      handover: {
        id: handoverId,
        number: 1,
        status: 'scanning',
        leaverAccountId: ana,
        preparedBy: siteAdmin.accountId,
        mayOpen: true,
        people: {
          [ana]: { name: 'Ana Silva', email: 'ana@example.com' },
          [siteAdmin.accountId]: { name: 'Ines Garcia', email: 'ines@example.com' },
        },
        items: 0,
        withSuccessor: 0,
        states: expect.objectContaining({ ready: 0, moved: 0 }) as unknown,
        pageUrl: null,
        note: null,
      },
    })
  })

  test('a leaver whose email Jira hides is still named, without an email', async () => {
    const site = await devSite()
    await startHandover(site, siteAdmin, { leaverAccountId: tom, requestKey: 'ITH-5' })

    const panel = await getRequestPanel(site, approver, request)

    expect(panel.handover?.people[tom]).toEqual({ name: 'Tom Reed', email: null })
  })

  test('while preparing it counts the items and those with a successor', async () => {
    const prepared = await linked()
    const { site, ref } = prepared
    const excluded = site.items.state.rows.find(
      (row) => row.handoverId === ref.handoverId && row.successor !== null,
    )
    if (!excluded) throw new Error('No chosen item')
    await site.items.include(ref.handoverId, excluded.id, false)

    const panel = await getRequestPanel(site, approver, request)

    const rows = site.items.state.rows.filter((row) => row.handoverId === ref.handoverId)
    expect(panel.handover).toMatchObject({
      status: 'preparing',
      items: rows.length,
      withSuccessor: rows.filter((row) => row.included && row.successor !== null).length,
    })
    expect(panel.handover?.withSuccessor).toBeGreaterThan(0)
    expect(panel.handover?.withSuccessor).toBeLessThan(rows.length)
  })

  test('once the page is written it links the page and says the comment was added', async () => {
    const prepared = await linked()
    await pageWritten(prepared)

    const panel = await getRequestPanel(prepared.site, approver, request)

    expect(panel.handover?.pageUrl).toMatch(new RegExp(`^${fakeSiteUrl}/wiki/spaces/IT/pages/`))
    expect(panel.handover?.note).toBe('added')
  })

  test('a finished handover shows its outcome', async () => {
    const prepared = await readyToApply(await linked())
    await applied(prepared)

    const panel = await getRequestPanel(prepared.site, approver, request)

    expect(panel.handover?.status).toBe('done')
    expect(panel.handover?.states.moved).toBeGreaterThan(0)
  })

  test('the comment not added says whether the caller is not an agent, or something else', async () => {
    const prepared = await linked()
    prepared.site.jira.state.agentIn = []
    await pageWritten(prepared)

    await expect(getRequestPanel(prepared.site, approver, request)).resolves.toMatchObject({
      handover: { note: 'not_agent' },
    })

    prepared.site.jira.state.agentIn = ['ITH']
    prepared.site.jsm.failNext('addInternalComment', 'refused')
    await pageWritten(prepared)

    await expect(getRequestPanel(prepared.site, approver, request)).resolves.toMatchObject({
      handover: { note: 'not_added' },
    })
  })

  test('after a cancelled handover, the newest one started from the request is shown', async () => {
    const site = await devSite()
    const first = await startHandover(site, siteAdmin, {
      leaverAccountId: ana,
      requestKey: 'ITH-5',
    })
    await cancelHandover(site, siteAdmin, { handoverId: first.handoverId })

    await expect(getRequestPanel(site, approver, request)).resolves.toMatchObject({
      handover: { id: first.handoverId, status: 'cancelled' },
    })

    const second = await startHandover(site, siteAdmin, {
      leaverAccountId: ana,
      requestKey: 'ITH-5',
    })

    expect(second).toMatchObject({ created: true, number: 2 })
    await expect(getRequestPanel(site, approver, request)).resolves.toMatchObject({
      handover: { id: second.handoverId, status: 'scanning' },
    })
  })

  test('a deleted request, or one the caller cannot see, is not visible', async () => {
    const site = await devSite()
    site.jira.state.workItems = site.jira.state.workItems.filter(({ key }) => key !== 'ITH-5')

    await expect(getRequestPanel(site, approver, request)).rejects.toMatchObject({
      code: 'NOT_VISIBLE',
    })
  })

  test('a work item outside every service project is not a request', async () => {
    const site = await devSite()
    const [softwareItem] = site.jira.state.workItems.filter(
      ({ projectKey }) => projectKey !== 'ITH',
    )

    await expect(
      getRequestPanel(site, approver, { requestKey: String(softwareItem?.key) }),
    ).rejects.toMatchObject({ code: 'NOT_VISIBLE' })
  })

  test('a refused or rate limited read of the request is passed on with its reason', async () => {
    const site = await devSite()
    site.jsm.failNext('readRequest', 'not-allowed')
    site.jsm.failNext('readRequest', 'rate-limited')

    await expect(getRequestPanel(site, approver, request)).rejects.toMatchObject({
      code: 'NOT_ALLOWED',
    })
    await expect(getRequestPanel(site, approver, request)).rejects.toMatchObject({
      code: 'RATE_LIMITED',
      retryAfterSeconds: 30,
    })
  })

  test('a preparer sees another preparer’s handover only by stage and preparer, with no counts, page or note', async () => {
    const site = await devSite()
    const { handoverId } = await startHandover(site, siteAdmin, {
      leaverAccountId: ana,
      requestKey: 'ITH-5',
    })
    await site.items.save(handoverId, 'preparer', [
      {
        itemType: 'filter',
        product: 'jira',
        mode: 'auto',
        refId: '1',
        title: 'Filter',
        url: null,
        context: {},
      },
    ])
    await site.handovers.savePage(handoverId, { pageId: '1', url: '/wiki/x/1', spaceId: '2' })
    const sam: Caller = {
      accountId: '712020:aaaaaaaa-0000-4000-8000-000000000002',
      role: 'preparer',
    }

    await expect(getRequestPanel(site, sam, request)).resolves.toMatchObject({
      handover: {
        id: handoverId,
        status: 'scanning',
        preparedBy: siteAdmin.accountId,
        mayOpen: false,
        items: 0,
        withSuccessor: 0,
        pageUrl: null,
        note: null,
      },
    })
    await expect(getRequestPanel(site, siteAdmin, request)).resolves.toMatchObject({
      handover: { mayOpen: true, items: 1, pageUrl: '/wiki/x/1' },
    })
  })
})
