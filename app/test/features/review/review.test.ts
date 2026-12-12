import { describe, expect, test } from 'vitest'
import { getPlan } from '../../../src/features/handover/get-plan'
import { editItem } from '../../../src/features/review/edit-item'
import { longestNote, readItemEdit, type Edit } from '../../../src/features/review/item-edit'
import { longestSendBackNote, readSendBack, sendBack } from '../../../src/features/review/send-back'
import {
  readDefaultChoice,
  setDefaultSuccessor,
} from '../../../src/features/review/set-default-successor'
import { submitPlan } from '../../../src/features/review/submit-plan'
import { previewStepKey } from '../../../src/features/apply/preview-cursor'
import { suggestStepKey } from '../../../src/features/suggest/suggest-cursor'
import {
  ana,
  approver,
  checked,
  itemOf,
  itemsOf,
  leaver,
  preparedSite,
  sam,
  submitted,
  tom,
  type ApplySite,
} from '../apply/apply-site'

const edit = ({ site, ref }: ApplySite, itemId: string, change: Edit) =>
  editItem(site, approver, { ...ref, itemId, edit: change })

const logged = ({ site }: ApplySite) =>
  site.actionLog.state.entries.map(({ action, result, from, to, itemId }) => ({
    action,
    result,
    from,
    to,
    itemId,
  }))

describe('reviewing a plan', () => {
  test('choosing a successor saves it, logs it, and names them by name and email', async () => {
    const prepared = await preparedSite()
    const filter = itemOf(prepared.site, 'filter')

    await expect(
      edit(prepared, filter.id, { field: 'successor', accountId: sam }),
    ).resolves.toEqual({
      saved: true,
      state: 'ready',
      people: { [sam]: { name: 'Sam Okafor', email: 'sam@example.com' } },
    })
    expect(itemOf(prepared.site, 'filter')).toMatchObject({ successor: sam, chosenBy: 'person' })
    expect(logged(prepared)).toEqual([
      { action: 'choose', result: 'ok', from: ana, to: sam, itemId: filter.id },
    ])
  })

  test('a successor who fails a check is refused with the reason, and nothing is saved', async () => {
    const prepared = await preparedSite()
    const filter = itemOf(prepared.site, 'filter')

    await expect(
      edit(prepared, filter.id, { field: 'successor', accountId: tom }),
    ).resolves.toEqual({ saved: false, refusal: 'inactive' })
    await expect(
      edit(prepared, filter.id, { field: 'successor', accountId: leaver }),
    ).resolves.toEqual({ saved: false, refusal: 'leaver' })
    expect(itemOf(prepared.site, 'filter').successor).toBe(ana)
    expect(logged(prepared)).toEqual([])
  })

  test('clearing the successor leaves the item needing a choice', async () => {
    const prepared = await preparedSite()
    const page = itemOf(prepared.site, 'page')

    await expect(edit(prepared, page.id, { field: 'successor', accountId: null })).resolves.toEqual(
      { saved: true, state: 'choose', people: {} },
    )
  })

  test('an excluded item is left alone, and including it again is logged too', async () => {
    const prepared = await preparedSite()
    const dashboard = itemOf(prepared.site, 'dashboard')

    await expect(
      edit(prepared, dashboard.id, { field: 'included', included: false }),
    ).resolves.toMatchObject({ saved: true, state: 'excluded' })
    await edit(prepared, dashboard.id, { field: 'included', included: true })

    expect(logged(prepared).map(({ action }) => action)).toEqual(['exclude', 'include'])
  })

  test('a note is kept with the item', async () => {
    const prepared = await preparedSite()
    const page = itemOf(prepared.site, 'page')

    await edit(prepared, page.id, { field: 'note', note: 'Sam reviews this weekly' })

    expect(itemOf(prepared.site, 'page').note).toBe('Sam reviews this weekly')
    expect(logged(prepared)).toEqual([
      { action: 'note', result: 'ok', from: null, to: null, itemId: page.id },
    ])
  })

  test('a checklist item takes a note but never a successor', async () => {
    const prepared = await preparedSite()
    const request = itemOf(prepared.site, 'request')

    await expect(
      edit(prepared, request.id, { field: 'successor', accountId: sam }),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' })
    await expect(
      edit(prepared, request.id, { field: 'note', note: 'Ask the service desk lead' }),
    ).resolves.toMatchObject({ saved: true, state: 'by_hand' })
  })

  test('a waiting plan is locked, except to choose for an item that needs it', async () => {
    const prepared = await preparedSite()
    prepared.site.jira.state.filters.push({
      id: '777',
      name: 'New',
      owner: leaver,
      projectId: null,
    })
    await submitted(prepared)
    await checked(prepared)
    const appeared = itemsOf(prepared.site, 'filter').find(({ refId }) => refId === '777')
    const page = itemOf(prepared.site, 'page')

    await expect(edit(prepared, page.id, { field: 'note', note: 'late' })).rejects.toMatchObject({
      code: 'LOCKED',
    })
    await expect(
      edit(prepared, page.id, { field: 'successor', accountId: sam }),
    ).rejects.toMatchObject({ code: 'LOCKED' })
    await expect(
      edit(prepared, appeared?.id ?? '', { field: 'successor', accountId: null }),
    ).rejects.toMatchObject({ code: 'LOCKED' })
    await expect(
      edit(prepared, appeared?.id ?? '', { field: 'successor', accountId: sam }),
    ).resolves.toMatchObject({ saved: true, state: 'ready' })
  })

  test('an applying plan cannot be edited, and unknown items are not visible', async () => {
    const prepared = await preparedSite()
    const page = itemOf(prepared.site, 'page')
    await prepared.site.handovers.move(prepared.ref.handoverId, 'preparing', 'applying')

    await expect(edit(prepared, page.id, { field: 'note', note: 'x' })).rejects.toMatchObject({
      code: 'INVALID_INPUT',
    })
    await expect(edit(prepared, '999', { field: 'note', note: 'x' })).rejects.toMatchObject({
      code: 'NOT_VISIBLE',
    })
    await expect(
      editItem(prepared.site, approver, {
        handoverId: '9',
        itemId: page.id,
        edit: { field: 'note', note: 'x' },
      }),
    ).rejects.toMatchObject({ code: 'NOT_VISIBLE' })
  })

  describe('a default successor', () => {
    const choose = (prepared: ApplySite, accountId: string, onlyUnchosen: boolean) =>
      setDefaultSuccessor(prepared.site, approver, {
        ...prepared.ref,
        accountId,
        onlyUnchosen,
      })

    test('fills only rows without a choice, and is remembered on the handover', async () => {
      const prepared = await preparedSite()
      const page = itemOf(prepared.site, 'page')
      await edit(prepared, page.id, { field: 'successor', accountId: null })

      await expect(choose(prepared, sam, true)).resolves.toEqual({ saved: true, chosen: 1 })

      expect(itemOf(prepared.site, 'page')).toMatchObject({ successor: sam, chosenBy: 'default' })
      expect(itemOf(prepared.site, 'filter').successor).toBe(ana)
      await expect(prepared.site.handovers.get(prepared.ref.handoverId)).resolves.toMatchObject({
        defaultSuccessor: sam,
      })
      expect(logged(prepared).at(-1)).toEqual({
        action: 'default',
        result: 'ok',
        from: null,
        to: sam,
        itemId: null,
      })
    })

    test('can replace every choice still to move, but not checklist rows', async () => {
      const prepared = await preparedSite()

      await expect(choose(prepared, sam, false)).resolves.toEqual({ saved: true, chosen: 8 })

      expect(itemOf(prepared.site, 'request').successor).toBeNull()
      expect(itemOf(prepared.site, 'whiteboard').successor).toBe(sam)
      const { review } = await getPlan(prepared.site, approver, prepared.ref)
      expect(review.successors).toEqual([{ accountId: sam, count: 7 }])
    })

    test('someone who cannot take things over is refused for all rows', async () => {
      const prepared = await preparedSite()

      await expect(choose(prepared, tom, false)).resolves.toEqual({
        saved: false,
        refusal: 'inactive',
      })
      await expect(choose(prepared, leaver, false)).resolves.toEqual({
        saved: false,
        refusal: 'leaver',
      })
      expect(itemOf(prepared.site, 'filter').successor).toBe(ana)
    })

    test('is set only while preparing', async () => {
      const prepared = await preparedSite()
      await submitted(prepared)

      await expect(choose(prepared, sam, false)).rejects.toMatchObject({ code: 'LOCKED' })
      await expect(
        setDefaultSuccessor(prepared.site, approver, {
          handoverId: '9',
          accountId: sam,
          onlyUnchosen: true,
        }),
      ).rejects.toMatchObject({ code: 'NOT_VISIBLE' })
    })
  })

  describe('submitting and sending back', () => {
    test('submitting moves the plan to waiting, ready for a fresh sweep, and is logged', async () => {
      const prepared = await preparedSite()

      await expect(submitPlan(prepared.site, approver, prepared.ref)).resolves.toEqual({
        submitted: true,
      })

      await expect(prepared.site.handovers.get(prepared.ref.handoverId)).resolves.toMatchObject({
        status: 'waiting',
      })
      await expect(
        prepared.site.steps.read(previewStepKey(prepared.ref.handoverId)),
      ).resolves.toMatchObject({ cursor: null, done: false })
      expect(logged(prepared).map(({ action }) => action)).toEqual(['submit'])
    })

    test('a plan whose suggestions have not finished cannot be submitted', async () => {
      const prepared = await preparedSite()
      prepared.site.steps.state.rows.delete(
        `${prepared.ref.handoverId}/${suggestStepKey(prepared.ref.handoverId).phase}/${suggestStepKey(prepared.ref.handoverId).step}`,
      )

      await expect(submitPlan(prepared.site, approver, prepared.ref)).rejects.toMatchObject({
        code: 'INVALID_INPUT',
      })
    })

    test('a busy sweep keeps the plan where it is', async () => {
      const prepared = await preparedSite()
      await prepared.site.steps.takeLease(previewStepKey(prepared.ref.handoverId), {
        owner: 'someone',
        now: prepared.site.clock.now(),
        until: prepared.site.clock.now() + 60_000,
      })

      await expect(submitPlan(prepared.site, approver, prepared.ref)).resolves.toEqual({
        submitted: false,
      })
      expect(logged(prepared)).toEqual([])
    })

    test('a plan submitted twice at once moves only once', async () => {
      const prepared = await preparedSite()
      await prepared.site.handovers.move(prepared.ref.handoverId, 'preparing', 'waiting')
      await prepared.site.handovers.move(prepared.ref.handoverId, 'waiting', 'preparing')
      const move = prepared.site.handovers.move
      prepared.site.handovers.move = () => Promise.resolve(false)

      await expect(submitPlan(prepared.site, approver, prepared.ref)).rejects.toMatchObject({
        code: 'INVALID_INPUT',
      })
      prepared.site.handovers.move = move
    })

    test('sending back reopens the plan for editing and clears the sweep', async () => {
      const prepared = await preparedSite()
      await submitted(prepared)
      await checked(prepared)

      await expect(
        sendBack(prepared.site, approver, { ...prepared.ref, note: 'Give the filters to Sam' }),
      ).resolves.toEqual({ sentBack: true })

      await expect(getPlan(prepared.site, approver, prepared.ref)).resolves.toMatchObject({
        handover: { status: 'sent_back' },
        sentBack: { by: approver.accountId, note: 'Give the filters to Sam' },
        preview: { by: null, finished: false },
      })
      expect(logged(prepared).map(({ action }) => action)).toEqual(['submit', 'check', 'send_back'])
    })

    test('a plan sent back whose log entry is missing shows no note rather than failing', async () => {
      const prepared = await preparedSite()
      await prepared.site.handovers.move(prepared.ref.handoverId, 'preparing', 'sent_back')

      await expect(getPlan(prepared.site, approver, prepared.ref)).resolves.toMatchObject({
        handover: { status: 'sent_back' },
        sentBack: null,
      })
    })

    test('a plan sent back can be edited and submitted again, and no longer shows the note', async () => {
      const prepared = await preparedSite()
      await submitted(prepared)
      await sendBack(prepared.site, approver, { ...prepared.ref, note: null })
      const page = itemOf(prepared.site, 'page')

      await expect(
        edit(prepared, page.id, { field: 'note', note: 'Sam asked' }),
      ).resolves.toMatchObject({ saved: true })
      await expect(
        setDefaultSuccessor(prepared.site, approver, {
          ...prepared.ref,
          accountId: sam,
          onlyUnchosen: true,
        }),
      ).resolves.toMatchObject({ saved: true })
      await expect(submitPlan(prepared.site, approver, prepared.ref)).resolves.toEqual({
        submitted: true,
      })
      await expect(getPlan(prepared.site, approver, prepared.ref)).resolves.toMatchObject({
        handover: { status: 'waiting' },
        sentBack: null,
      })
    })

    test('the send back note is optional, trimmed, and refused when too long', () => {
      expect(readSendBack({ handoverId: '5' })).toEqual({ handoverId: '5', note: null })
      expect(readSendBack({ handoverId: '5', note: '  Ask Sam  ' })).toEqual({
        handoverId: '5',
        note: 'Ask Sam',
      })
      expect(readSendBack({ handoverId: '5', note: ' ' })).toEqual({ handoverId: '5', note: null })
      for (const note of ['n'.repeat(longestSendBackNote + 1), 7]) {
        expect(() => readSendBack({ handoverId: '5', note })).toThrow(
          expect.objectContaining({ code: 'INVALID_INPUT' }),
        )
      }
      expect(() => readSendBack(null)).toThrow(expect.objectContaining({ code: 'INVALID_INPUT' }))
    })

    test('only a waiting plan is sent back; a busy sweep or a lost race keeps it', async () => {
      const prepared = await preparedSite()

      await expect(
        sendBack(prepared.site, approver, { ...prepared.ref, note: null }),
      ).rejects.toMatchObject({
        code: 'INVALID_INPUT',
      })
      await expect(
        sendBack(prepared.site, approver, { handoverId: '9', note: null }),
      ).rejects.toMatchObject({
        code: 'NOT_VISIBLE',
      })
      await expect(submitPlan(prepared.site, approver, { handoverId: '9' })).rejects.toMatchObject({
        code: 'NOT_VISIBLE',
      })
      await submitted(prepared)
      await prepared.site.steps.takeLease(previewStepKey(prepared.ref.handoverId), {
        owner: 'someone',
        now: prepared.site.clock.now(),
        until: prepared.site.clock.now() + 60_000,
      })
      await expect(
        sendBack(prepared.site, approver, { ...prepared.ref, note: null }),
      ).resolves.toEqual({
        sentBack: false,
      })
      prepared.site.clock.advance(120_000)
      prepared.site.handovers.move = () => Promise.resolve(false)
      await expect(
        sendBack(prepared.site, approver, { ...prepared.ref, note: null }),
      ).rejects.toMatchObject({
        code: 'INVALID_INPUT',
      })
    })
  })

  describe('what the screen may send', () => {
    test('an edit names the handover, the item, a known field and a text value', () => {
      expect(
        readItemEdit({ handoverId: '4', itemId: '12', field: 'successor', value: sam }),
      ).toEqual({ handoverId: '4', itemId: '12', edit: { field: 'successor', accountId: sam } })
      expect(
        readItemEdit({ handoverId: '4', itemId: '12', field: 'successor', value: '' }),
      ).toMatchObject({
        edit: { accountId: null },
      })
      expect(
        readItemEdit({ handoverId: '4', itemId: '12', field: 'included', value: 'false' }),
      ).toMatchObject({
        edit: { field: 'included', included: false },
      })
      expect(
        readItemEdit({ handoverId: '4', itemId: '12', field: 'note', value: '  hi  ' }),
      ).toMatchObject({
        edit: { field: 'note', note: 'hi' },
      })
      expect(
        readItemEdit({ handoverId: '4', itemId: '12', field: 'note', value: '   ' }),
      ).toMatchObject({
        edit: { field: 'note', note: null },
      })
    })

    test.each([
      { handoverId: '4', itemId: '0', field: 'note', value: 'x' },
      { handoverId: '4', itemId: '12', field: 'note', value: 'x'.repeat(longestNote + 1) },
      { handoverId: '4', itemId: '12', field: 'included', value: 'yes' },
      { handoverId: '4', itemId: '12', field: 'included', value: true },
      { handoverId: '4', itemId: '12', field: 'successor', value: 'not an id' },
      { handoverId: '4', itemId: '12', field: 'title', value: 'x' },
      { handoverId: '4', field: 'note', value: 'x' },
      null,
    ])('%j is refused', (payload) => {
      expect(() => readItemEdit(payload)).toThrow(
        expect.objectContaining({ code: 'INVALID_INPUT' }) as Error,
      )
    })

    test('a default names a person and whether it fills only rows without a choice', () => {
      expect(readDefaultChoice({ handoverId: '4', accountId: sam, onlyUnchosen: 'true' })).toEqual({
        handoverId: '4',
        accountId: sam,
        onlyUnchosen: true,
      })
      for (const payload of [
        { handoverId: '4', accountId: sam, onlyUnchosen: true },
        { handoverId: '4', accountId: 'unknown', onlyUnchosen: 'false' },
        null,
      ]) {
        expect(() => readDefaultChoice(payload)).toThrow(
          expect.objectContaining({ code: 'INVALID_INPUT' }) as Error,
        )
      }
    })
  })
})
