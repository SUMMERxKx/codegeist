import { describe, expect, test } from 'vitest'
import { applyStepKey } from '../../../src/features/apply/apply-cursor'
import { approvePlan } from '../../../src/features/apply/approve-plan'
import { readMarkedRef } from '../../../src/features/apply/plan-mark'
import { getPlan } from '../../../src/features/handover/get-plan'
import {
  approved,
  approver,
  checked,
  itemOf,
  leaver,
  otherAdmin,
  preparedSite,
  submitted,
  type ApplySite,
} from './apply-site'

const checkedSite = async (): Promise<ApplySite> => {
  const prepared = await preparedSite()
  await submitted(prepared)
  await checked(prepared)
  return prepared
}

describe('approving a plan', () => {
  test('approval starts applying and is logged with who approved', async () => {
    const ready = await checkedSite()

    await expect(approved(ready)).resolves.toEqual({ approved: true })

    await expect(ready.site.handovers.get(ready.ref.handoverId)).resolves.toMatchObject({
      status: 'applying',
    })
    expect(ready.site.actionLog.state.entries.filter(({ action }) => action === 'approve')).toEqual(
      [expect.objectContaining({ actor: approver.accountId, result: 'ok' })],
    )
  })

  test('only the admin whose sweep it is can approve', async () => {
    const ready = await checkedSite()

    await expect(approved(ready, otherAdmin)).rejects.toMatchObject({ code: 'INVALID_INPUT' })
  })

  test('a plan not swept yet cannot be approved', async () => {
    const prepared = await preparedSite()
    await submitted(prepared)

    await expect(approved(prepared)).rejects.toMatchObject({ code: 'INVALID_INPUT' })
  })

  test('a plan that changed after the admin opened it is a conflict', async () => {
    const ready = await checkedSite()
    const { review } = await getPlan(ready.site, approver, ready.ref)
    await ready.site.actionLog.add({
      handoverId: ready.ref.handoverId,
      itemId: null,
      actor: otherAdmin.accountId,
      action: 'choose',
      result: 'ok',
      from: null,
      to: null,
      detail: null,
    })

    await expect(
      approvePlan(ready.site, approver, { ...ready.ref, mark: review.mark }),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
  })

  test('a plan with items that still need a successor cannot be approved', async () => {
    const prepared = await preparedSite()
    prepared.site.jira.state.filters.push({
      id: '777',
      name: 'New',
      owner: leaver,
      projectId: null,
    })
    await submitted(prepared)
    await checked(prepared)

    await expect(approved(prepared)).rejects.toMatchObject({ code: 'INVALID_INPUT' })
  })

  test('a busy apply step answers not approved, and the plan keeps waiting', async () => {
    const ready = await checkedSite()
    await ready.site.steps.takeLease(applyStepKey(ready.ref.handoverId), {
      owner: 'someone',
      now: ready.site.clock.now(),
      until: ready.site.clock.now() + 60_000,
    })

    await expect(approved(ready)).resolves.toEqual({ approved: false })
    await expect(ready.site.handovers.get(ready.ref.handoverId)).resolves.toMatchObject({
      status: 'waiting',
    })
  })

  test('only a waiting plan can be approved, and an unknown one is not visible', async () => {
    const prepared = await preparedSite()

    await expect(approved(prepared)).rejects.toMatchObject({ code: 'INVALID_INPUT' })
    await expect(
      approvePlan(prepared.site, approver, { handoverId: '9', mark: '0' }),
    ).rejects.toMatchObject({ code: 'NOT_VISIBLE' })
    expect(itemOf(prepared.site, 'filter').status).toBe('planned')
  })

  test('the approval names the handover and the plan mark it saw', () => {
    expect(readMarkedRef({ handoverId: '12', mark: '4' })).toEqual({ handoverId: '12', mark: '4' })
    for (const payload of [{ handoverId: '12' }, { handoverId: '12', mark: 'x' }, null]) {
      expect(() => readMarkedRef(payload)).toThrow(
        expect.objectContaining({ code: 'INVALID_INPUT' }) as Error,
      )
    }
  })
})
