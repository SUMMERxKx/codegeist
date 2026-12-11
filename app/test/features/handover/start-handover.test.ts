import { describe, expect, test } from 'vitest'
import { readLeaverChoice, startHandover } from '../../../src/features/handover/start-handover'
import { devSite, siteAdmin } from '../../fakes/dev-site'

const leaver = '712020:aaaaaaaa-0000-4000-8000-000000000004'
const appAccount = '557058:bbbbbbbb-0000-4000-8000-000000000001'

describe('starting a handover', () => {
  test('a deactivated person can be chosen, and the handover is opened in their name', async () => {
    const site = await devSite()

    const answer = await startHandover(site, siteAdmin, { leaverAccountId: leaver })

    expect(answer).toEqual({ handoverId: expect.any(String) as string, number: 1, created: true })
    await expect(site.handovers.get(answer.handoverId)).resolves.toMatchObject({
      leaverAccountId: leaver,
      leaverName: 'Tom Reed',
      preparedBy: siteAdmin.accountId,
      status: 'scanning',
    })
  })

  test('a leaver with an open handover gets that one back, and no second is opened', async () => {
    const site = await devSite()
    const first = await startHandover(site, siteAdmin, { leaverAccountId: leaver })

    const second = await startHandover(
      site,
      { accountId: '712020:other-admin' },
      {
        leaverAccountId: leaver,
      },
    )

    expect(second).toEqual({ ...first, created: false })
    expect(site.handovers.state.rows).toHaveLength(1)
  })

  test('each new leaver gets the next handover number', async () => {
    const site = await devSite()
    await startHandover(site, siteAdmin, { leaverAccountId: leaver })

    const next = await startHandover(site, siteAdmin, { leaverAccountId: siteAdmin.accountId })

    expect(next).toMatchObject({ number: 2, created: true })
  })

  test('an app or customer account cannot be a leaver', async () => {
    const site = await devSite()

    await expect(
      startHandover(site, siteAdmin, { leaverAccountId: appAccount }),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' })
    expect(site.handovers.state.rows).toEqual([])
  })

  test('an account Jira does not show is not visible, and nothing is opened', async () => {
    const site = await devSite()

    await expect(
      startHandover(site, siteAdmin, { leaverAccountId: '712020:gone' }),
    ).rejects.toMatchObject({ code: 'NOT_VISIBLE' })
    expect(site.handovers.state.rows).toEqual([])
  })

  test('the choice must name an account id', () => {
    expect(readLeaverChoice({ leaverAccountId: leaver })).toEqual({ leaverAccountId: leaver })
    for (const payload of [
      null,
      {},
      { leaverAccountId: 7 },
      { leaverAccountId: 'unknown' },
      { leaverAccountId: 'a b' },
    ]) {
      expect(() => readLeaverChoice(payload)).toThrow(
        expect.objectContaining({ code: 'INVALID_INPUT' }),
      )
    }
  })
})
