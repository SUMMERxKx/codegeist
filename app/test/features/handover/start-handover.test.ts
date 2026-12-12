import { describe, expect, test } from 'vitest'
import { readLeaverChoice, startHandover } from '../../../src/features/handover/start-handover'
import { devSite, siteAdmin } from '../../fakes/dev-site'

const leaver = '712020:aaaaaaaa-0000-4000-8000-000000000004'
const appAccount = '557058:bbbbbbbb-0000-4000-8000-000000000001'

describe('starting a handover', () => {
  test('a deactivated person can be chosen, and the handover is opened in their name', async () => {
    const site = await devSite()

    const answer = await startHandover(site, siteAdmin, {
      leaverAccountId: leaver,
      requestKey: null,
    })

    expect(answer).toEqual({
      handoverId: expect.any(String) as string,
      number: 1,
      created: true,
      requestKey: null,
    })
    await expect(site.handovers.get(answer.handoverId)).resolves.toMatchObject({
      leaverAccountId: leaver,
      leaverName: 'Tom Reed',
      preparedBy: siteAdmin.accountId,
      status: 'scanning',
    })
  })

  test('a leaver with an open handover gets that one back, and no second is opened', async () => {
    const site = await devSite()
    const first = await startHandover(site, siteAdmin, {
      leaverAccountId: leaver,
      requestKey: null,
    })

    const second = await startHandover(
      site,
      { accountId: '712020:other-admin', role: 'admin' },
      { leaverAccountId: leaver, requestKey: null },
    )

    expect(second).toEqual({ ...first, created: false })
    expect(site.handovers.state.rows).toHaveLength(1)
  })

  test('each new leaver gets the next handover number', async () => {
    const site = await devSite()
    await startHandover(site, siteAdmin, { leaverAccountId: leaver, requestKey: null })

    const next = await startHandover(site, siteAdmin, {
      leaverAccountId: siteAdmin.accountId,
      requestKey: null,
    })

    expect(next).toMatchObject({ number: 2, created: true })
  })

  test('an app or customer account cannot be a leaver', async () => {
    const site = await devSite()

    await expect(
      startHandover(site, siteAdmin, { leaverAccountId: appAccount, requestKey: null }),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' })
    expect(site.handovers.state.rows).toEqual([])
  })

  test('an account Jira does not show is not visible, and nothing is opened', async () => {
    const site = await devSite()

    await expect(
      startHandover(site, siteAdmin, { leaverAccountId: '712020:gone', requestKey: null }),
    ).rejects.toMatchObject({ code: 'NOT_VISIBLE' })
    expect(site.handovers.state.rows).toEqual([])
  })

  test('the choice must name an account id, and may name a request by its key', () => {
    expect(readLeaverChoice({ leaverAccountId: leaver })).toEqual({
      leaverAccountId: leaver,
      requestKey: null,
    })
    expect(readLeaverChoice({ leaverAccountId: leaver, requestKey: 'ITH-5' })).toEqual({
      leaverAccountId: leaver,
      requestKey: 'ITH-5',
    })
    for (const payload of [
      null,
      {},
      { leaverAccountId: 7 },
      { leaverAccountId: 'unknown' },
      { leaverAccountId: 'a b' },
      { leaverAccountId: leaver, requestKey: null },
      { leaverAccountId: leaver, requestKey: 'ith-5' },
      { leaverAccountId: leaver, requestKey: 'ITH-0' },
      { leaverAccountId: leaver, requestKey: 'ITH' },
    ]) {
      expect(() => readLeaverChoice(payload)).toThrow(
        expect.objectContaining({ code: 'INVALID_INPUT' }),
      )
    }
  })
})

describe('starting a handover from a request', () => {
  test('the handover is linked to the request it was started from', async () => {
    const site = await devSite()

    const answer = await startHandover(site, siteAdmin, {
      leaverAccountId: leaver,
      requestKey: 'ITH-5',
    })

    expect(answer).toMatchObject({ created: true, requestKey: 'ITH-5' })
    await expect(site.handovers.latestForRequest('ITH-5')).resolves.toMatchObject({
      id: answer.handoverId,
      leaverAccountId: leaver,
    })
  })

  test('a leaver’s open handover started elsewhere is linked to the request, not doubled', async () => {
    const site = await devSite()
    const first = await startHandover(site, siteAdmin, {
      leaverAccountId: leaver,
      requestKey: null,
    })

    const again = await startHandover(site, siteAdmin, {
      leaverAccountId: leaver,
      requestKey: 'ITH-5',
    })

    expect(again).toEqual({ ...first, created: false, requestKey: 'ITH-5' })
    expect(site.handovers.state.rows).toHaveLength(1)
  })

  test('an open handover already linked to another request stays linked to that one', async () => {
    const site = await devSite()
    await startHandover(site, siteAdmin, { leaverAccountId: leaver, requestKey: 'ITH-6' })

    const again = await startHandover(site, siteAdmin, {
      leaverAccountId: leaver,
      requestKey: 'ITH-5',
    })

    expect(again).toMatchObject({ created: false, requestKey: 'ITH-6' })
    await expect(site.handovers.latestForRequest('ITH-5')).resolves.toBeUndefined()
  })

  test('a request that was deleted, or that the caller cannot see, starts nothing', async () => {
    const site = await devSite()

    await expect(
      startHandover(site, siteAdmin, { leaverAccountId: leaver, requestKey: 'ITH-999' }),
    ).rejects.toMatchObject({ code: 'NOT_VISIBLE' })
    expect(site.handovers.state.rows).toEqual([])
  })

  test('a request Jira refuses to show stops the start with its reason', async () => {
    const site = await devSite()
    site.jsm.failNext('readRequest', 'not-allowed')

    await expect(
      startHandover(site, siteAdmin, { leaverAccountId: leaver, requestKey: 'ITH-5' }),
    ).rejects.toMatchObject({ code: 'NOT_ALLOWED' })
    expect(site.handovers.state.rows).toEqual([])
  })
})
