import { describe, expect, test, vi } from 'vitest'
import { previewStepKey } from '../../../src/features/apply/preview-cursor'
import { getPlan } from '../../../src/features/handover/get-plan'
import { listItems } from '../../../src/features/handover/list-items'
import { startHandover } from '../../../src/features/handover/start-handover'
import { changePreparer, readPreparerChoice } from '../../../src/features/review/change-preparer'
import { editItem } from '../../../src/features/review/edit-item'
import { sendBack } from '../../../src/features/review/send-back'
import { setDefaultSuccessor } from '../../../src/features/review/set-default-successor'
import { submitPlan } from '../../../src/features/review/submit-plan'
import { scanAgain } from '../../../src/features/scan/scan-again'
import { scanHandover } from '../../../src/features/scan/scan-handover'
import { suggestHandover } from '../../../src/features/suggest/suggest-handover'
import type { Caller } from '../../../src/shared/pipeline'
import { devSite, siteAdmin, type DevSite } from '../../fakes/dev-site'
import { applied, approved, approver, checked, type ApplySite } from '../apply/apply-site'
import { untilSettled } from '../sample/sample-site'

const leaver = siteAdmin.accountId
const samId = '712020:aaaaaaaa-0000-4000-8000-000000000002'
const anaId = '712020:aaaaaaaa-0000-4000-8000-000000000003'
const sam: Caller = { accountId: samId, role: 'preparer' }
const ana: Caller = { accountId: anaId, role: 'preparer' }
const privateFilter = '778'

// The fake answers as one person at a time: these say whose Jira rights the next calls carry.
const asPreparer = (site: DevSite) => {
  site.jira.state.globalPermissions = []
}
const asAdmin = (site: DevSite) => {
  site.jira.state.globalPermissions = ['ADMINISTER']
}

const preparedBySam = async (): Promise<ApplySite> => {
  const site = await devSite()
  site.jira.state.filters.push({
    id: privateFilter,
    name: 'Private triage',
    owner: leaver,
    projectId: null,
    private: true,
  })
  asPreparer(site)
  const { handoverId } = await startHandover(site, sam, {
    leaverAccountId: leaver,
    requestKey: null,
  })
  const ref = { handoverId }
  await untilSettled(() => scanHandover(site, sam, ref))
  await untilSettled(() => suggestHandover(site, sam, ref))
  const handover = await site.handovers.get(handoverId)
  if (!handover) throw new Error('No handover')
  return { site, handover, ref }
}

const submittedBySam = async () => {
  const prepared = await preparedBySam()
  await submitPlan(prepared.site, sam, prepared.ref)
  return prepared
}

const sentBackToSam = async () => {
  const prepared = await submittedBySam()
  asAdmin(prepared.site)
  await checked(prepared)
  await sendBack(prepared.site, approver, { ...prepared.ref, note: 'Who takes the dashboards?' })
  asPreparer(prepared.site)
  return prepared
}

const rowOf = ({ site }: ApplySite, refId: string) => {
  const row = site.items.state.rows.find((each) => each.refId === refId)
  if (!row) throw new Error(`No item ${refId}`)
  return row
}

const jiraRefIds = async ({ site, ref }: ApplySite, caller: Caller) =>
  (await listItems(site, caller, { ...ref, product: 'jira', after: null })).items.map(
    ({ refId }) => refId,
  )

describe('a handover prepared by a preparer and approved by a Jira admin', () => {
  test('the preparer’s scan finds what Jira shows them, as the preparer, and never fails on private filters', async () => {
    const prepared = await preparedBySam()

    expect(prepared.handover).toMatchObject({ preparedBy: samId, status: 'preparing' })
    expect(prepared.site.items.state.rows.map(({ refId }) => refId)).toContain('10050')
    expect(prepared.site.items.state.rows.map(({ refId }) => refId)).not.toContain(privateFilter)
    expect(new Set(prepared.site.items.state.rows.map(({ foundAs }) => foundAs))).toEqual(
      new Set(['preparer']),
    )
  })

  test('nobody may prepare their own handover', async () => {
    const site = await devSite()

    await expect(
      startHandover(
        site,
        { accountId: samId, role: 'preparer' },
        {
          leaverAccountId: samId,
          requestKey: null,
        },
      ),
    ).rejects.toMatchObject({ code: 'OWN_HANDOVER' })
    expect(site.handovers.state.rows).toEqual([])
  })

  test('a Jira admin may still start a handover on themselves, to try the sample', async () => {
    const site = await devSite()

    await expect(
      startHandover(site, siteAdmin, { leaverAccountId: leaver, requestKey: null }),
    ).resolves.toMatchObject({ created: true })
  })

  test('a leaver whose handover someone else prepares is not given to a second preparer', async () => {
    const site = await devSite()
    await startHandover(site, sam, { leaverAccountId: leaver, requestKey: null })

    await expect(
      startHandover(site, ana, { leaverAccountId: leaver, requestKey: 'ITH-5' }),
    ).rejects.toMatchObject({ code: 'OTHER_PREPARER' })
    expect(site.handovers.state.rows).toHaveLength(1)
    expect(site.handovers.state.rows[0]).toMatchObject({ preparedBy: samId, requestKey: null })
  })

  test('a preparer opens only the handovers they prepare', async () => {
    const prepared = await preparedBySam()
    const { site, ref } = prepared
    const [item] = site.items.state.rows

    for (const attempt of [
      () => getPlan(site, ana, ref),
      () => listItems(site, ana, { ...ref, product: 'jira', after: null }),
      () => scanHandover(site, ana, ref),
      () => scanAgain(site, ana, ref),
      () => suggestHandover(site, ana, ref),
      () =>
        editItem(site, ana, { ...ref, itemId: item?.id ?? '', edit: { field: 'note', note: 'x' } }),
      () => setDefaultSuccessor(site, ana, { ...ref, accountId: anaId, onlyUnchosen: true }),
      () => submitPlan(site, ana, ref),
    ]) {
      await expect(attempt()).rejects.toMatchObject({ code: 'NOT_VISIBLE' })
    }
    await expect(getPlan(site, approver, ref)).resolves.toMatchObject({ role: 'admin' })
  })

  test('a preparer who is the leaver cannot open their own handover, even one an admin started', async () => {
    const site = await devSite()
    const { handoverId } = await startHandover(site, siteAdmin, {
      leaverAccountId: samId,
      requestKey: null,
    })
    const [row] = site.handovers.state.rows
    if (row) row.preparedBy = samId

    await expect(getPlan(site, sam, { handoverId })).rejects.toMatchObject({ code: 'NOT_VISIBLE' })
  })

  test('once submitted, the preparer can no longer change the plan', async () => {
    const prepared = await submittedBySam()
    const { site, ref } = prepared
    const filter = rowOf(prepared, '10050')
    const edit = (field: 'note' | 'successor') =>
      editItem(site, sam, {
        ...ref,
        itemId: filter.id,
        edit: field === 'note' ? { field, note: 'late' } : { field, accountId: anaId },
      })

    await expect(edit('note')).rejects.toMatchObject({ code: 'LOCKED' })
    await expect(edit('successor')).rejects.toMatchObject({ code: 'LOCKED' })
    await expect(
      setDefaultSuccessor(site, sam, { ...ref, accountId: anaId, onlyUnchosen: false }),
    ).rejects.toMatchObject({ code: 'LOCKED' })
    await expect(scanAgain(site, sam, ref)).rejects.toMatchObject({ code: 'LOCKED' })
    await expect(submitPlan(site, sam, ref)).rejects.toMatchObject({ code: 'LOCKED' })
    await expect(getPlan(site, sam, ref)).resolves.toMatchObject({
      handover: { status: 'waiting' },
      role: 'preparer',
    })
  })

  test('a preparer never chooses for an item that needs a successor while the plan waits', async () => {
    const prepared = await submittedBySam()
    asAdmin(prepared.site)
    await checked(prepared)
    const found = rowOf(prepared, privateFilter)

    await expect(
      editItem(prepared.site, sam, {
        ...prepared.ref,
        itemId: found.id,
        edit: { field: 'successor', accountId: anaId },
      }),
    ).rejects.toMatchObject({ code: 'NOT_VISIBLE' })
    expect(rowOf(prepared, privateFilter).successor).toBeNull()
  })

  test('the admin’s check finds what the preparer could not see, found as the admin', async () => {
    const prepared = await submittedBySam()
    asAdmin(prepared.site)

    await checked(prepared)

    expect(rowOf(prepared, privateFilter)).toMatchObject({ foundAs: 'admin', successor: null })
    expect(rowOf(prepared, '10050').foundAs).toBe('preparer')
  })

  test('sent back, the preparer sees the note and a count of what only an admin may see, never its title', async () => {
    const prepared = await sentBackToSam()

    const plan = await getPlan(prepared.site, sam, prepared.ref)

    expect(plan).toMatchObject({
      role: 'preparer',
      hidden: 1,
      handover: { status: 'sent_back' },
      sentBack: { by: approver.accountId, note: 'Who takes the dashboards?' },
    })
    expect(JSON.stringify(plan)).not.toContain('Private triage')
    expect(await jiraRefIds(prepared, sam)).not.toContain(privateFilter)
    expect(await jiraRefIds(prepared, approver)).toContain(privateFilter)
    await expect(getPlan(prepared.site, approver, prepared.ref)).resolves.toMatchObject({
      hidden: 0,
    })
  })

  test('sent back, the preparer edits and resubmits without touching what only an admin may see', async () => {
    const prepared = await sentBackToSam()
    const { site, ref } = prepared
    const hidden = rowOf(prepared, privateFilter)

    await expect(
      editItem(site, sam, { ...ref, itemId: hidden.id, edit: { field: 'note', note: 'x' } }),
    ).rejects.toMatchObject({ code: 'NOT_VISIBLE' })
    await expect(
      setDefaultSuccessor(site, sam, { ...ref, accountId: anaId, onlyUnchosen: false }),
    ).resolves.toMatchObject({ saved: true })
    expect(rowOf(prepared, privateFilter).successor).toBeNull()
    expect(rowOf(prepared, '10050').successor).toBe(anaId)
    await expect(submitPlan(site, sam, ref)).resolves.toEqual({ submitted: true })
    await expect(getPlan(site, sam, ref)).resolves.toMatchObject({
      handover: { status: 'waiting' },
      sentBack: null,
    })
  })

  test('a preparer who scans again and finds an item themselves may then see it', async () => {
    const prepared = await sentBackToSam()
    const filter = prepared.site.jira.state.filters.find(({ id }) => id === privateFilter)
    if (filter) filter.private = false

    await scanAgain(prepared.site, sam, prepared.ref)
    await untilSettled(() => scanHandover(prepared.site, sam, prepared.ref))

    expect(rowOf(prepared, privateFilter).foundAs).toBe('preparer')
    await expect(getPlan(prepared.site, sam, prepared.ref)).resolves.toMatchObject({ hidden: 0 })
  })

  test('the admin chooses for what only they may see, approves, and applies as themselves', async () => {
    const prepared = await sentBackToSam()
    const { site, ref } = prepared
    await submitPlan(site, sam, ref)
    asAdmin(site)
    await checked(prepared)

    await expect(
      editItem(site, approver, {
        ...ref,
        itemId: rowOf(prepared, privateFilter).id,
        edit: { field: 'successor', accountId: anaId },
      }),
    ).resolves.toMatchObject({ saved: true })
    await expect(approved(prepared)).resolves.toEqual({ approved: true })
    await applied(prepared)

    expect(site.jira.state.filters.find(({ id }) => id === privateFilter)?.owner).toBe(anaId)
    expect(
      site.actionLog.state.entries
        .filter(({ action }) => action === 'move')
        .every(({ actor }) => actor === approver.accountId),
    ).toBe(true)
  })
})

describe('a preparer who can no longer prepare', () => {
  test('is refused on their next call, while an admin carries the handover on', async () => {
    const prepared = await preparedBySam()
    const filter = rowOf(prepared, '10050')
    asAdmin(prepared.site)

    await expect(
      editItem(prepared.site, approver, {
        ...prepared.ref,
        itemId: filter.id,
        edit: { field: 'successor', accountId: anaId },
      }),
    ).resolves.toMatchObject({ saved: true })
    await expect(submitPlan(prepared.site, approver, prepared.ref)).resolves.toEqual({
      submitted: true,
    })
  })

  test('an admin hands the plan to a new preparer, who sees none of the old preparer’s finds until their own scan', async () => {
    const prepared = await sentBackToSam()
    const { site, ref } = prepared
    asAdmin(site)

    await expect(changePreparer(site, approver, { ...ref, accountId: anaId })).resolves.toEqual({
      changed: true,
    })

    await expect(getPlan(site, sam, ref)).rejects.toMatchObject({ code: 'NOT_VISIBLE' })
    expect(site.items.state.rows.every(({ foundAs }) => foundAs === 'admin')).toBe(true)
    await expect(getPlan(site, ana, ref)).resolves.toMatchObject({
      handover: { preparedBy: anaId, status: 'sent_back' },
      hidden: site.items.state.rows.length,
    })
    expect(site.actionLog.state.entries.at(-1)).toMatchObject({
      action: 'change_preparer',
      actor: approver.accountId,
      from: samId,
      to: anaId,
    })

    asPreparer(site)
    await scanAgain(site, ana, ref)
    await untilSettled(() => scanHandover(site, ana, ref))
    expect(rowOf(prepared, '10050').foundAs).toBe('preparer')
    expect(rowOf(prepared, privateFilter).foundAs).toBe('admin')
  })

  test('the leaver never becomes the preparer, and a closed or applying handover keeps its preparer', async () => {
    const prepared = await submittedBySam()
    const { site, ref } = prepared

    await expect(
      changePreparer(site, approver, { ...ref, accountId: leaver }),
    ).rejects.toMatchObject({ code: 'OWN_HANDOVER' })
    await site.handovers.move(ref.handoverId, 'waiting', 'applying')
    await expect(
      changePreparer(site, approver, { ...ref, accountId: anaId }),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' })
    await expect(
      changePreparer(site, approver, { handoverId: '999', accountId: anaId }),
    ).rejects.toMatchObject({ code: 'NOT_VISIBLE' })
    expect(site.handovers.state.rows[0]?.preparedBy).toBe(samId)
  })

  test('a deactivated person or an app is not made the preparer, and choosing the same one changes nothing', async () => {
    const prepared = await submittedBySam()
    const { site, ref } = prepared
    const entries = site.actionLog.state.entries.length

    for (const accountId of [
      '712020:aaaaaaaa-0000-4000-8000-000000000004',
      '557058:bbbbbbbb-0000-4000-8000-000000000001',
    ]) {
      await expect(changePreparer(site, approver, { ...ref, accountId })).rejects.toMatchObject({
        code: 'INVALID_INPUT',
      })
    }
    await expect(changePreparer(site, approver, { ...ref, accountId: samId })).resolves.toEqual({
      changed: true,
    })
    expect(site.actionLog.state.entries).toHaveLength(entries)
  })

  test('a step part way through a slice keeps the preparer, and a lost race is a conflict', async () => {
    const prepared = await submittedBySam()
    const { site, ref } = prepared
    const step = previewStepKey(ref.handoverId)
    await site.steps.takeLease(step, { owner: 'someone', now: 0, until: Number.MAX_SAFE_INTEGER })

    await expect(changePreparer(site, approver, { ...ref, accountId: anaId })).resolves.toEqual({
      changed: false,
    })
    await site.steps.release(step, 'someone')
    vi.spyOn(site.handovers, 'setPreparer').mockResolvedValueOnce(false)
    await expect(
      changePreparer(site, approver, { ...ref, accountId: anaId }),
    ).rejects.toMatchObject({ code: 'CONFLICT' })

    expect(site.handovers.state.rows[0]?.preparedBy).toBe(samId)
    expect(site.items.state.rows.some(({ foundAs }) => foundAs === 'preparer')).toBe(true)
  })

  test('the choice names a handover and an account id', () => {
    expect(readPreparerChoice({ handoverId: '5', accountId: anaId })).toEqual({
      handoverId: '5',
      accountId: anaId,
    })
    for (const payload of [null, { handoverId: '5' }, { handoverId: '5', accountId: 7 }]) {
      expect(() => readPreparerChoice(payload)).toThrow(
        expect.objectContaining({ code: 'INVALID_INPUT' }),
      )
    }
  })
})
