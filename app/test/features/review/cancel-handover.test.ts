import { describe, expect, test } from 'vitest'
import { previewStepKey } from '../../../src/features/apply/preview-cursor'
import { retryFailed } from '../../../src/features/apply/retry-failed'
import { getPlan } from '../../../src/features/handover/get-plan'
import { editItem } from '../../../src/features/review/edit-item'
import { cancelHandover } from '../../../src/features/review/cancel-handover'
import { submitPlan } from '../../../src/features/review/submit-plan'
import { scanHandover } from '../../../src/features/scan/scan-handover'
import { scanStepKey } from '../../../src/features/scan/scan-cursor'
import { suggestHandover } from '../../../src/features/suggest/suggest-handover'
import { refusalFor } from '../../../src/features/suggest/successor-checks'
import { successorChecksFor } from '../../../src/features/review/successor-checks-for'
import {
  applied,
  approver,
  checked,
  itemOf,
  leaver,
  preparedSite,
  readyToApply,
  sam,
  submitted,
  type ApplySite,
} from '../apply/apply-site'

const cancel = ({ site, ref }: ApplySite) => cancelHandover(site, approver, ref)

const cancelsLogged = ({ site }: ApplySite) =>
  site.actionLog.state.entries.filter(({ action }) => action === 'cancel')

describe('cancelling a handover', () => {
  test('a preparing handover is cancelled, logged, and frees its leaver for a new handover', async () => {
    const prepared = await preparedSite()

    await expect(cancel(prepared)).resolves.toEqual({ cancelled: true })

    await expect(prepared.site.handovers.get(prepared.ref.handoverId)).resolves.toMatchObject({
      status: 'cancelled',
    })
    expect(cancelsLogged(prepared)).toEqual([
      expect.objectContaining({ actor: approver.accountId, result: 'ok', itemId: null }),
    ])
    await expect(prepared.site.handovers.isLeaving(leaver)).resolves.toBe(false)
    await expect(
      prepared.site.handovers.start({
        leaverAccountId: leaver,
        leaverName: 'Ines Garcia',
        startedBy: approver.accountId,
        source: 'admin_page',
        requestKey: null,
      }),
    ).resolves.toMatchObject({ created: true, handover: { number: 2 } })
  })

  test('nothing in the products is touched, and the plan is kept as a record', async () => {
    const prepared = await preparedSite()
    const filtersBefore = structuredClone(prepared.site.jira.state.filters)

    await cancel(prepared)

    expect(prepared.site.jira.state.filters).toEqual(filtersBefore)
    expect(itemOf(prepared.site, 'filter')).toMatchObject({ status: 'planned' })
    await expect(getPlan(prepared.site, approver, prepared.ref)).resolves.toMatchObject({
      handover: { status: 'cancelled' },
      scan: { finished: true },
      suggest: { finished: true },
    })
  })

  test('a leaver whose handover was cancelled can be picked as a successor again', async () => {
    const prepared = await preparedSite()
    const { site } = prepared
    const filter = itemOf(site, 'filter')
    await site.handovers.start({
      leaverAccountId: sam,
      leaverName: 'Sam Okafor',
      startedBy: approver.accountId,
      source: 'admin_page',
      requestKey: null,
    })
    const samHandover = (await site.handovers.listRecent(null)).find(
      ({ leaverAccountId }) => leaverAccountId === sam,
    )
    if (!samHandover) throw new Error('No handover for Sam')
    const checks = () => successorChecksFor(site, samHandover)

    await expect(refusalFor(checks(), filter, leaver)).resolves.toBe('leaving')
    await cancel(prepared)

    await expect(refusalFor(checks(), filter, leaver)).resolves.toBeNull()
  })

  test('a handover still scanning, or waiting for approval, can be cancelled too', async () => {
    const scanning = await preparedSite()
    await scanning.site.handovers.move(scanning.ref.handoverId, 'preparing', 'scanning')
    const waiting = await preparedSite()
    await submitted(waiting)
    await checked(waiting)

    await expect(cancel(scanning)).resolves.toEqual({ cancelled: true })
    await expect(cancel(waiting)).resolves.toEqual({ cancelled: true })
  })

  test('a cancelled handover no longer scans, suggests, takes edits or is submitted', async () => {
    const prepared = await preparedSite()
    await prepared.site.handovers.move(prepared.ref.handoverId, 'preparing', 'scanning')
    await prepared.site.steps.save(scanStepKey(prepared.ref.handoverId), 'nobody', {
      cursor: null,
      done: false,
      processed: 0,
    })
    await cancel(prepared)
    const filter = itemOf(prepared.site, 'filter')

    for (const attempt of [
      () => scanHandover(prepared.site, approver, prepared.ref),
      () => suggestHandover(prepared.site, approver, prepared.ref),
      () => submitPlan(prepared.site, approver, prepared.ref),
      () =>
        editItem(prepared.site, approver, {
          ...prepared.ref,
          itemId: filter.id,
          edit: { field: 'note', note: 'x' },
        }),
    ]) {
      await expect(attempt()).rejects.toMatchObject({ code: 'INVALID_INPUT' })
    }
  })

  test('a handover applying, finished or already cancelled cannot be cancelled', async () => {
    const applying = await readyToApply()
    const done = await readyToApply()
    await applied(done)
    const cancelled = await preparedSite()
    await cancel(cancelled)

    for (const site of [applying, done, cancelled]) {
      await expect(cancel(site)).rejects.toMatchObject({ code: 'INVALID_INPUT' })
    }
    await expect(
      cancelHandover(applying.site, approver, { handoverId: '9' }),
    ).rejects.toMatchObject({ code: 'NOT_VISIBLE' })
  })

  test('while a scan, suggestion or check is running a slice, nothing is cancelled', async () => {
    const waiting = await preparedSite()
    await submitted(waiting)
    const now = waiting.site.clock.now()
    await waiting.site.steps.takeLease(previewStepKey(waiting.ref.handoverId), {
      owner: 'another tab',
      now,
      until: now + 60_000,
    })

    await expect(cancel(waiting)).resolves.toEqual({ cancelled: false })

    await expect(waiting.site.handovers.get(waiting.ref.handoverId)).resolves.toMatchObject({
      status: 'waiting',
    })
    expect(cancelsLogged(waiting)).toEqual([])
  })

  test('a plan submitted or approved at the same moment is a conflict, and is not cancelled', async () => {
    const prepared = await preparedSite()
    const close = prepared.site.handovers.close
    prepared.site.handovers.close = () => Promise.resolve(false)

    await expect(cancel(prepared)).rejects.toMatchObject({ code: 'CONFLICT' })

    prepared.site.handovers.close = close
    expect(cancelsLogged(prepared)).toEqual([])
  })
})

describe('finishing a handover', () => {
  test('applying the last item closes the handover and frees its leaver', async () => {
    const ready = await readyToApply()
    await expect(ready.site.handovers.isLeaving(leaver)).resolves.toBe(true)

    await applied(ready)

    await expect(ready.site.handovers.get(ready.ref.handoverId)).resolves.toMatchObject({
      status: 'done',
    })
    await expect(ready.site.handovers.isLeaving(leaver)).resolves.toBe(false)
  })

  test('items not moved can still be retried after the handover closed, and it closes again', async () => {
    const ready = await readyToApply()
    ready.site.jira.failNext('changeFilterOwner', 'refused')
    await applied(ready)

    await expect(retryFailed(ready.site, approver, ready.ref)).resolves.toEqual({ retried: 1 })
    await applied(ready)

    expect(itemOf(ready.site, 'filter')).toMatchObject({ status: 'applied' })
    await expect(ready.site.handovers.get(ready.ref.handoverId)).resolves.toMatchObject({
      status: 'done',
    })
    await expect(ready.site.handovers.isLeaving(leaver)).resolves.toBe(false)
  })
})
