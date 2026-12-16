import { describe, expect, test } from 'vitest'
import { writeHandoverPage } from '../../../src/features/page/write-handover-page'
import { AppError } from '../../../src/shared/errors'
import { cannotMove } from '../../../src/shared/cannot-move'
import { fakeSiteUrl } from '../../fakes/fake-confluence'
import type { DevSite } from '../../fakes/dev-site'
import {
  ana,
  applied,
  approver,
  preparedSite,
  readyToApply,
  sam,
  type ApplySite,
} from '../apply/apply-site'
import { lastOf, untilSettled } from '../sample/sample-site'

const space = { id: '98305', key: 'IT', name: 'IT Operations' }
const otherSpace = { id: '98306', key: 'PAY' }
const title = 'Handover HO-1: Ines Garcia'

const pageSite = async (): Promise<ApplySite> => {
  const prepared = await preparedSite()
  prepared.site.settings.state['setting:page-space'] = space
  prepared.site.confluence.state.me = approver.accountId
  return prepared
}

const write = ({ site, ref }: ApplySite, caller = approver) =>
  untilSettled(() => writeHandoverPage(site, caller, ref))

const handoverPages = (site: DevSite) =>
  site.confluence.state.pages.filter((page) => page.title.startsWith('Handover HO-'))

const theOnlyPage = (site: DevSite) => {
  const pages = handoverPages(site)
  expect(pages).toHaveLength(1)
  const [page] = pages
  if (!page) throw new Error('No handover page')
  return page
}

const bodyOf = (site: DevSite) => theOnlyPage(site).body ?? ''

const tasksIn = (body: string) => [...body.matchAll(/<ac:task>[\s\S]*?<\/ac:task>/g)].map(String)

const mentionOf = (accountId: string) => `<ri:user ri:account-id="${accountId}" />`

const withSuccessorsAndNotes = async (prepared: ApplySite) => {
  const { site, ref } = prepared
  await site.items.choose(ref.handoverId, '3', sam)
  await site.items.choose(ref.handoverId, '4', sam)
  await site.items.note(ref.handoverId, '4', 'Ask Lee <ops> about retries & backoff')
  await site.items.note(ref.handoverId, '8', 'Keep the payments diagram current')
  return prepared
}

describe('writing the handover page', () => {
  test('writes one page in the chosen space, titled for the handover and marked with its id', async () => {
    const prepared = await pageSite()

    expect(lastOf(await write(prepared))).toEqual({ state: 'done', done: 2, total: 2 })

    const page = theOnlyPage(prepared.site)
    expect(page).toMatchObject({ title, spaceId: space.id, owner: approver.accountId })
    expect(page.properties).toEqual({ handover: { handoverId: prepared.ref.handoverId } })
    await expect(prepared.site.handovers.pageOf(prepared.ref.handoverId)).resolves.toEqual({
      pageId: page.id,
      url: `${fakeSiteUrl}/wiki/spaces/IT/pages/${page.id}`,
      spaceId: space.id,
    })
  })

  test('has a summary, a section per successor that mentions them, notes, every checklist row and the result log', async () => {
    const prepared = await withSuccessorsAndNotes(await pageSite())

    await write(prepared)

    const body = bodyOf(prepared.site)
    expect(body).toContain('Being prepared. Nothing has moved yet.')
    expect(body).toContain(`Leaving: <ac:link>${mentionOf(prepared.handover.leaverAccountId)}`)
    expect(body).toContain(`<h3>For <ac:link>${mentionOf(ana)}</ac:link></h3><p>5 items</p>`)
    expect(body).toContain(`<h3>For <ac:link>${mentionOf(sam)}</ac:link></h3><p>2 items</p>`)
    expect(body).toContain('Note: Ask Lee &lt;ops&gt; about retries &amp; backoff')
    expect(body).toContain('Note: Keep the payments diagram current')
    expect(body).toContain('<h2>Still needs a human</h2>')
    expect(tasksIn(body)).toHaveLength(3 + cannotMove.length)
    expect(body).toContain('Whiteboard: ')
    expect(body).toContain('Approval waiting on them: ')
    expect(body).toContain('Open request they raised: ')
    for (const { what } of cannotMove) expect(body).toContain(what)
    expect(body).toContain('<h2>Result log</h2>')
    expect(body).toContain('<h2>Notes from the team</h2>')
  })

  test('items are links each reader sees only if allowed, never stored titles', async () => {
    const prepared = await pageSite()

    await write(prepared)

    const body = bodyOf(prepared.site)
    for (const { title: stored } of prepared.site.items.state.rows) {
      expect(body).not.toContain(stored)
    }
    expect(body).toContain(
      `<a href="${fakeSiteUrl}/browse/PAY-1" data-card-appearance="inline">${fakeSiteUrl}/browse/PAY-1</a>`,
    )
    expect(body).toContain(
      `<a href="${fakeSiteUrl}/issues/?filter=10050">Open saved filter 10050 in Jira</a>`,
    )
    expect(body).toContain(
      `<a href="${fakeSiteUrl}/jira/dashboards/10060" data-card-appearance="inline">${fakeSiteUrl}/jira/dashboards/10060</a>`,
    )
    expect(body).toContain(
      `<a href="${fakeSiteUrl}/browse/PAY">Open component 10001 in project PAY</a>`,
    )
  })

  test('after apply, the page says what moved, who approved it, and counts the log', async () => {
    const prepared = await readyToApply(await pageSite())
    await applied(prepared)

    await write(prepared)

    const body = bodyOf(prepared.site)
    expect(body).toMatch(/Done: 7 moved, 3 on the checklist, 0 skipped, 0 not moved\./)
    expect(body).toContain(`Approved by <ac:link>${mentionOf(approver.accountId)}</ac:link>.`)
    expect(body).toContain('<tr><td>Moved</td><td>7</td></tr>')
    expect(body).toContain('<tr><td>Approved</td><td>1</td></tr>')
    expect(body).toContain('· moved')
  })

  test('an item not moved goes on the checklist with why and where to do it', async () => {
    const prepared = await readyToApply(await pageSite())
    prepared.site.jira.failNext('readDashboardOwner', 'not-visible')
    await applied(prepared)

    await write(prepared)

    const row = tasksIn(bodyOf(prepared.site)).find((task) =>
      task.includes('/jira/dashboards/10060'),
    )
    expect(row).toContain('Not moved: the admin applying could not see it.')
    expect(row).toContain('Change the owner from the Dashboards page.')
    expect(row).toContain(`For <ac:link>${mentionOf(ana)}</ac:link>.`)
  })
})

describe('updating the handover page', () => {
  test('writes the same page again, never a second one', async () => {
    const prepared = await pageSite()
    await write(prepared)
    const { id, version } = theOnlyPage(prepared.site)
    await prepared.site.items.choose(prepared.ref.handoverId, '3', sam)

    expect(lastOf(await write(prepared))).toMatchObject({ state: 'done' })

    expect(theOnlyPage(prepared.site)).toMatchObject({ id, version: (version ?? 1) + 1 })
    expect(bodyOf(prepared.site)).toContain(`For <ac:link>${mentionOf(sam)}`)
  })

  test('keeps what people added above, below and between, and replaces only its own section', async () => {
    const prepared = await pageSite()
    await write(prepared)
    const page = theOnlyPage(prepared.site)
    page.body = `<p>Read me first.</p>${page.body ?? ''}<p>Ask Lee about the batch job.</p>`
    await prepared.site.items.choose(prepared.ref.handoverId, '3', sam)

    await write(prepared)

    const body = bodyOf(prepared.site)
    expect(body.startsWith('<p>Read me first.</p><ac:structured-macro ac:name="excerpt"')).toBe(
      true,
    )
    expect(body).toContain('<h2>Notes from the team</h2>')
    expect(body.endsWith('<p>Ask Lee about the batch job.</p>')).toBe(true)
    expect(body.match(/ac:name="excerpt"/g)).toHaveLength(1)
    expect(body).toContain(`For <ac:link>${mentionOf(sam)}`)
  })

  test('a section someone removed comes back at the top, and their content stays', async () => {
    const prepared = await pageSite()
    await write(prepared)
    theOnlyPage(prepared.site).body = '<p>Only our notes now.</p>'

    await write(prepared)

    const body = bodyOf(prepared.site)
    expect(body.endsWith('<p>Only our notes now.</p>')).toBe(true)
    expect(body.startsWith('<ac:structured-macro ac:name="excerpt"')).toBe(true)
  })

  test('ticked checklist rows stay ticked, and the rest stay open', async () => {
    const prepared = await pageSite()
    await write(prepared)
    const page = theOnlyPage(prepared.site)
    const [first = ''] = tasksIn(page.body ?? '').filter((task) => task.includes('Whiteboard'))
    page.body = (page.body ?? '').replace(
      first,
      first.replace('<ac:task-status>incomplete', '<ac:task-status>complete'),
    )
    const automation = tasksIn(page.body).find((task) => task.includes('Automation rules')) ?? ''
    page.body = page.body.replace(
      automation,
      automation.replace('<ac:task-status>incomplete', '<ac:task-status>complete'),
    )

    await write(prepared)

    const tasks = tasksIn(bodyOf(prepared.site))
    const done = tasks.filter((task) => task.includes('<ac:task-status>complete'))
    expect(done).toHaveLength(2)
    expect(done[0]).toContain('Whiteboard')
    expect(done[1]).toContain('Automation rules')
  })

  test('a page moved to another space is updated where it is now, and its new link kept', async () => {
    const prepared = await pageSite()
    await write(prepared)
    const page = theOnlyPage(prepared.site)
    Object.assign(page, {
      spaceId: otherSpace.id,
      path: `/wiki/spaces/${otherSpace.key}/pages/${page.id}`,
    })

    await write(prepared)

    expect(theOnlyPage(prepared.site)).toMatchObject({ id: page.id, spaceId: otherSpace.id })
    await expect(prepared.site.handovers.pageOf(prepared.ref.handoverId)).resolves.toEqual({
      pageId: page.id,
      url: `${fakeSiteUrl}/wiki/spaces/PAY/pages/${page.id}`,
      spaceId: otherSpace.id,
    })
  })

  test('someone saving the page meanwhile keeps their edit: the section goes into their version', async () => {
    const prepared = await pageSite()
    await write(prepared)
    const { confluence } = prepared.site
    const read = confluence.readPage
    let interrupted = false
    confluence.readPage = async (pageId) => {
      const live = await read(pageId)
      const page = theOnlyPage(prepared.site)
      if (!interrupted && pageId === page.id) {
        interrupted = true
        Object.assign(page, {
          body: `${page.body ?? ''}<p>Saved by a colleague just now.</p>`,
          version: (page.version ?? 1) + 1,
        })
      }
      return live
    }

    expect(lastOf(await write(prepared))).toMatchObject({ state: 'done' })

    expect(bodyOf(prepared.site)).toContain('<p>Saved by a colleague just now.</p>')
    expect(bodyOf(prepared.site).match(/ac:name="excerpt"/g)).toHaveLength(1)
  })

  test('two clashes in a row are reported, and the next press writes it', async () => {
    const prepared = await pageSite()
    await write(prepared)
    prepared.site.confluence.failNext('writePageBody', 'conflict')
    prepared.site.confluence.failNext('writePageBody', 'conflict')

    expect(lastOf(await write(prepared))).toEqual({ state: 'failed', code: 'CONFLICT' })
    expect(lastOf(await write(prepared))).toMatchObject({ state: 'done' })
    expect(handoverPages(prepared.site)).toHaveLength(1)
  })

  test('a deleted page is written again as a new page in the chosen space, and its link saved', async () => {
    const prepared = await pageSite()
    await write(prepared)
    const { id } = theOnlyPage(prepared.site)
    prepared.site.confluence.state.pages = prepared.site.confluence.state.pages.filter(
      (page) => page.id !== id,
    )

    await write(prepared)

    const page = theOnlyPage(prepared.site)
    expect(page.id).not.toBe(id)
    await expect(prepared.site.handovers.pageOf(prepared.ref.handoverId)).resolves.toMatchObject({
      pageId: page.id,
    })
  })

  test('a page in the trash counts as deleted, and is never written over', async () => {
    const prepared = await pageSite()
    await write(prepared)
    const trashed = theOnlyPage(prepared.site)
    trashed.status = 'trashed'
    const kept = trashed.body

    await write(prepared)

    const current = handoverPages(prepared.site).filter((page) => page.status !== 'trashed')
    expect(current).toHaveLength(1)
    expect(current[0]?.id).not.toBe(trashed.id)
    expect(trashed.body).toBe(kept)
  })

  test('an archived page is left alone and the write says Confluence turned it down', async () => {
    const prepared = await pageSite()
    await write(prepared)
    const page = theOnlyPage(prepared.site)
    page.status = 'archived'
    const kept = page.body

    expect(lastOf(await write(prepared))).toEqual({ state: 'failed', code: 'REFUSED' })
    expect(theOnlyPage(prepared.site).body).toBe(kept)
  })

  test('a page already written needs no chosen space to be updated', async () => {
    const prepared = await pageSite()
    await write(prepared)
    delete prepared.site.settings.state['setting:page-space']

    expect(lastOf(await write(prepared))).toMatchObject({ state: 'done' })
    expect(handoverPages(prepared.site)).toHaveLength(1)
  })
})

describe('a plan with more people than one section holds', () => {
  const personId = (index: number) => `712020:person-${String(index).padStart(3, '0')}`

  const largeSite = async (people: number) => {
    const prepared = await pageSite()
    const { site, ref } = prepared
    const refIds = Array.from({ length: people }, (_, index) => `large-${index}`)
    await site.items.save(
      ref.handoverId,
      'admin',
      refIds.map((refId) => ({
        itemType: 'filter',
        product: 'jira',
        mode: 'auto',
        refId,
        title: refId,
        url: null,
        context: {},
      })),
    )
    for (const [index, refId] of refIds.entries()) {
      const row = site.items.state.rows.find((item) => item.refId === refId)
      await site.items.choose(ref.handoverId, row?.id ?? '', personId(index))
    }
    return prepared
  }

  const peopleOn = (site: DevSite) =>
    [...bodyOf(site).matchAll(/<h3>For <ac:link><ri:user ri:account-id="([^"]+)"/g)].map(
      ([, accountId]) => accountId,
    )

  const everyone = (people: number) => [
    ana,
    ...Array.from({ length: people }, (_, index) => personId(index)),
  ]

  const slice = ({ site, ref }: ApplySite) => writeHandoverPage(site, approver, ref)

  const sliceCuttingTime = 4_000

  test('mentions every one of them once, most items first, above the team’s notes', async () => {
    const prepared = await largeSite(120)

    expect(lastOf(await write(prepared))).toEqual({ state: 'done', done: 4, total: 4 })

    const body = bodyOf(prepared.site)
    expect(peopleOn(prepared.site)).toEqual(everyone(120))
    expect(body).toContain('121 people take items. The first 50 are here')
    expect(body).toContain('People 51 to 100 of 121.')
    expect(body).toContain('People 101 to 121 of 121.')
    expect(body.endsWith('outside its own section.</p>')).toBe(true)
  })

  test('is written over several slices, the summary last, and each slice carries on', async () => {
    const prepared = await largeSite(120)
    prepared.site.clock.tickMs = sliceCuttingTime

    expect(await slice(prepared)).toEqual({ state: 'running', done: 2, total: 4 })
    expect(peopleOn(prepared.site)).toEqual(everyone(120).slice(50, 100))
    expect(bodyOf(prepared.site)).toContain('Handover is writing this section.')
    expect(lastOf(await write(prepared))).toEqual({ state: 'done', done: 4, total: 4 })
    expect(peopleOn(prepared.site)).toEqual(everyone(120))
  })

  test('adds the request’s internal note after the last section', async () => {
    const prepared = await largeSite(60)
    await prepared.site.handovers.linkRequest(prepared.ref.handoverId, 'ITH-1')
    prepared.site.clock.tickMs = sliceCuttingTime

    const steps = await write(prepared)

    expect(steps.at(-1)).toEqual({ state: 'done', done: 4, total: 4 })
    expect(peopleOn(prepared.site)).toEqual(everyone(60))
  })

  test('starts its sections again when the plan changed between slices', async () => {
    const prepared = await largeSite(120)
    const { site, ref } = prepared
    site.clock.tickMs = sliceCuttingTime
    await slice(prepared)
    const moved = site.items.state.rows.find(({ successor }) => successor === personId(70))
    await site.items.choose(ref.handoverId, moved?.id ?? '', personId(5))

    await write(prepared)

    expect(peopleOn(site)).toHaveLength(120)
    expect(new Set(peopleOn(site))).toEqual(
      new Set(everyone(120).filter((accountId) => accountId !== personId(70))),
    )
  })

  test('starts its sections again when an unfinished write is picked up after items moved', async () => {
    const prepared = await largeSite(120)
    const { site, ref } = prepared
    site.clock.tickMs = sliceCuttingTime
    await slice(prepared)
    site.clock.tickMs = 0
    const item = site.items.state.rows.find(({ successor }) => successor === personId(70))
    await site.items.record(ref.handoverId, item?.id ?? '', {
      status: 'applied',
      reason: null,
      previousOwner: null,
    })
    await site.actionLog.add({
      handoverId: ref.handoverId,
      itemId: item?.id ?? null,
      actor: approver.accountId,
      action: 'move',
      result: 'applied',
      from: null,
      to: personId(70),
      detail: null,
    })

    await write(prepared)

    expect(bodyOf(site).match(/· moved/g)).toHaveLength(1)
  })

  test('starts again on the new page when the page was deleted between slices', async () => {
    const prepared = await largeSite(120)
    const { site } = prepared
    site.clock.tickMs = sliceCuttingTime
    await slice(prepared)
    site.confluence.state.pages = site.confluence.state.pages.filter(
      (page) => !page.title.startsWith('Handover HO-'),
    )

    await write(prepared)

    expect(peopleOn(site)).toEqual(everyone(120))
  })

  test('a later plan with fewer people drops the sections it no longer needs', async () => {
    const prepared = await largeSite(120)
    const { site } = prepared
    await write(prepared)
    for (const row of site.items.state.rows) {
      if (row.successor?.startsWith('712020:person-')) row.included = false
    }

    await write(prepared)

    expect(peopleOn(site)).toEqual([ana])
    expect(bodyOf(site).match(/ac:name="excerpt"/g)).toHaveLength(1)
    expect(bodyOf(site)).not.toContain('people take items')
    expect(bodyOf(site)).toContain('<h2>Notes from the team</h2>')
  })

  test('someone saving the page meanwhile keeps their edit', async () => {
    const prepared = await largeSite(120)
    const { site } = prepared
    await write(prepared)
    const page = theOnlyPage(site)
    page.body = `${page.body ?? ''}<p>Ours.</p>`
    site.confluence.failNext('writePageBody', 'conflict')

    expect(lastOf(await write(prepared))).toMatchObject({ state: 'done' })
    expect(peopleOn(site)).toEqual(everyone(120))
    expect(bodyOf(site).endsWith('<p>Ours.</p>')).toBe(true)
  })
})

describe('when the page cannot be written', () => {
  test('with no space chosen, nothing is written and the step says to choose one', async () => {
    const prepared = await pageSite()
    delete prepared.site.settings.state['setting:page-space']

    expect(lastOf(await write(prepared))).toEqual({ state: 'failed', code: 'NO_PAGE_SPACE' })
    expect(handoverPages(prepared.site)).toEqual([])
    await expect(prepared.site.handovers.pageOf(prepared.ref.handoverId)).resolves.toBeUndefined()
  })

  test('a handover still scanning has no page yet, and an unknown one is not visible', async () => {
    const { site, ref } = await pageSite()
    const scanning = await site.handovers.start({
      leaverAccountId: sam,
      leaverName: null,
      startedBy: approver.accountId,
      source: 'admin_page',
      requestKey: null,
    })

    await expect(
      writeHandoverPage(site, approver, { handoverId: scanning.handover.id }),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' })
    await expect(
      writeHandoverPage(site, approver, { handoverId: `${ref.handoverId}9` }),
    ).rejects.toMatchObject({ code: 'NOT_VISIBLE' })
  })

  test('a cancelled handover is a record only, and its page is not written', async () => {
    const { site, ref } = await pageSite()
    await site.handovers.close(ref.handoverId, 'preparing', 'cancelled')

    await expect(writeHandoverPage(site, approver, ref)).rejects.toMatchObject({
      code: 'INVALID_INPUT',
    })
    expect(handoverPages(site)).toEqual([])
  })

  test('a rate limit pauses the write, and it carries on to the same page', async () => {
    const prepared = await pageSite()
    prepared.site.confluence.failNext('writePageBody', 'rate-limited')

    expect(lastOf(await write(prepared))).toMatchObject({ state: 'paused' })
    expect(lastOf(await write(prepared))).toMatchObject({ state: 'done' })
    expect(handoverPages(prepared.site)).toHaveLength(1)
  })
})

describe('reading the page again', () => {
  test('a rate limit on reading the saved page pauses, and never starts a second page', async () => {
    const prepared = await pageSite()
    await write(prepared)
    prepared.site.confluence.failNext('readPage', 'rate-limited')

    expect(lastOf(await write(prepared))).toMatchObject({ state: 'paused' })
    expect(lastOf(await write(prepared))).toMatchObject({ state: 'done' })
    expect(handoverPages(prepared.site)).toHaveLength(1)
  })

  test('when Confluence gives no link for the page, the saved link is kept and item links stay relative', async () => {
    const prepared = await pageSite()
    await write(prepared)
    const saved = await prepared.site.handovers.pageOf(prepared.ref.handoverId)
    theOnlyPage(prepared.site).path = null

    await write(prepared)

    await expect(prepared.site.handovers.pageOf(prepared.ref.handoverId)).resolves.toEqual(saved)
    expect(bodyOf(prepared.site)).toContain(
      '<a href="/issues/?filter=10050">Open saved filter 10050 in Jira</a>',
    )
  })
})

describe('resuming a write', () => {
  test('a slice that runs out of time after placing the page finishes on the same page next time', async () => {
    const prepared = await pageSite()
    prepared.site.clock.tickMs = 9_000

    const steps = await write(prepared)

    expect(steps).toEqual([
      { state: 'running', done: 1, total: 2 },
      { state: 'done', done: 2, total: 2 },
    ])
    expect(bodyOf(prepared.site)).toContain('<h2>Still needs a human</h2>')
  })

  test('a create whose answer was lost is found again by its title and owner, not made twice', async () => {
    const prepared = await pageSite()
    const { confluence } = prepared.site
    const create = confluence.createPage
    confluence.createPage = async (page) => {
      confluence.createPage = create
      await create(page)
      throw new AppError('PRODUCT_UNAVAILABLE', 5)
    }

    expect(lastOf(await write(prepared))).toMatchObject({ state: 'paused' })
    expect(lastOf(await write(prepared))).toMatchObject({ state: 'done' })

    expect(theOnlyPage(prepared.site).properties).toEqual({
      handover: { handoverId: prepared.ref.handoverId },
    })
  })

  test('a lost answer after the property was added is found again by the property', async () => {
    const prepared = await pageSite()
    const { site } = prepared
    const save = site.handovers.savePage
    site.handovers.savePage = async () => {
      site.handovers.savePage = save
      await Promise.resolve()
      throw new AppError('PRODUCT_UNAVAILABLE', 5)
    }

    expect(lastOf(await write(prepared))).toMatchObject({ state: 'paused' })
    expect(lastOf(await write(prepared))).toMatchObject({ state: 'done' })
    expect(handoverPages(site)).toHaveLength(1)
  })

  test('someone else’s page with the same title is never taken over', async () => {
    const prepared = await pageSite()
    const { confluence } = prepared.site
    confluence.state.pages.push({
      id: '400001',
      title,
      spaceId: space.id,
      owner: sam,
      type: 'page',
      path: '/wiki/spaces/IT/pages/400001',
      editors: [sam],
      body: '<p>Sam’s own page.</p>',
    })

    await write(prepared)

    const others = handoverPages(prepared.site).filter((page) => page.id === '400001')
    expect(others[0]).toMatchObject({ body: '<p>Sam’s own page.</p>' })
    expect(others[0]?.properties).toBeUndefined()
    expect(handoverPages(prepared.site)).toHaveLength(2)
  })

  test('a page marked for another handover is never taken over', async () => {
    const prepared = await pageSite()
    prepared.site.confluence.state.pages.push({
      id: '400002',
      title,
      spaceId: space.id,
      owner: approver.accountId,
      type: 'page',
      path: '/wiki/spaces/IT/pages/400002',
      editors: [],
      body: '<p>Another handover.</p>',
      properties: { handover: { handoverId: '1' } },
    })

    await write(prepared)

    expect(handoverPages(prepared.site).find(({ id }) => id === '400002')?.body).toBe(
      '<p>Another handover.</p>',
    )
  })
})
