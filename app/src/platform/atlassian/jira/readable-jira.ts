import { AppError } from '../../../shared/errors'
import { inBatches } from '../in-batches'
import { productPath, readJson, type ProductHttp } from '../product-http'
import type { FilterReach, JiraReadRef } from './jira-port'

type Page = { values?: { id: string | number }[]; isLast?: boolean }

type IssuesAnswer = { issues?: { id: string }[]; issueErrors?: unknown[] }

const issuesPerCall = 100
const projectsPerCall = 50
const filtersPerCall = 200
const pageSize = 100
export const dashboardPages = 5

const idQuery = (ids: string[]) => ids.map((id) => productPath`id=${id}`).join('&')

const unlessRefused = async (read: () => Promise<string[]>): Promise<string[]> => {
  try {
    return await read()
  } catch (error) {
    if (error instanceof AppError && (error.code === 'NOT_VISIBLE' || error.code === 'NOT_ALLOWED'))
      return []
    throw error
  }
}

// Answers which of these the caller can see in Jira now, each as kind/id. Jira leaves out what it
// does not show the caller; anything it could not check fails the call instead.
export const readableJira = async (
  http: ProductHttp,
  refs: JiraReadRef[],
  reach: FilterReach,
): Promise<string[]> => {
  const get = async (path: string) => readJson(await http({ method: 'GET', path }))

  const pagedIds = async (path: string, wanted: string[], mostPages = Infinity) => {
    const found = new Set<string>()
    let startAt = 0
    for (let page = 0; page < mostPages && found.size < wanted.length; page++) {
      const { values = [], isLast } = (await get(
        `${path}${productPath`&startAt=${startAt}&maxResults=${pageSize}`}`,
      )) as Page
      for (const { id } of values) if (wanted.includes(id.toString())) found.add(id.toString())
      if (isLast !== false || values.length === 0) return { found: [...found], complete: true }
      startAt += values.length
    }
    return { found: [...found], complete: found.size === wanted.length }
  }

  // A search by JQL answers 400 for the whole list when it names one issue the caller cannot see.
  // This call leaves that issue out, and lists in issueErrors only what it failed to read.
  const issues = (ids: string[]) =>
    inBatches(ids, issuesPerCall, async (batch) => {
      const answer = await http({
        method: 'POST',
        path: '/rest/api/3/issue/bulkfetch',
        body: { issueIdsOrKeys: batch, fields: ['created'] },
      })
      const body = (await readJson(answer)) as IssuesAnswer
      if ((body.issueErrors ?? []).length > 0) throw new AppError('PRODUCT_UNAVAILABLE')
      return (body.issues ?? []).map(({ id }) => id)
    })

  const projects = (ids: string[]) =>
    inBatches(
      ids,
      projectsPerCall,
      async (batch) =>
        (await pagedIds(`/rest/api/3/project/search?${idQuery(batch)}`, batch)).found,
    )

  const filters = (ids: string[]) =>
    inBatches(ids, filtersPerCall, async (batch) => {
      const admin = reach === 'all' ? '&overrideSharePermissions=true' : ''
      return (await pagedIds(`/rest/api/3/filter/search?${idQuery(batch)}${admin}`, batch)).found
    })

  // Dashboard search cannot filter by id, so on a site with many dashboards the few not found in
  // its first pages are asked for one by one.
  const dashboards = async (ids: string[]) => {
    const { found, complete } = await pagedIds(
      '/rest/api/3/dashboard/search?orderBy=name',
      ids,
      dashboardPages,
    )
    if (complete) return found
    const rest = ids.filter((id) => !found.includes(id))
    const others = await Promise.all(
      rest.map((id) =>
        unlessRefused(async () => {
          await get(productPath`/rest/api/3/dashboard/${id}`)
          return [id]
        }),
      ),
    )
    return [...found, ...others.flat()]
  }

  const inProjects = async (group: JiraReadRef[], pathFor: (projectKey: string) => string) => {
    const keys = [...new Set(group.flatMap(({ projectKey }) => projectKey ?? []))]
    const found = await Promise.all(
      keys.map((key) => {
        const ids = group.filter(({ projectKey }) => projectKey === key).map(({ id }) => id)
        return unlessRefused(async () => (await pagedIds(pathFor(key), ids)).found)
      }),
    )
    return found.flat()
  }

  const readers: Record<
    JiraReadRef['kind'],
    (ids: string[], group: JiraReadRef[]) => Promise<string[]>
  > = {
    issue: issues,
    project: projects,
    filter: filters,
    dashboard: dashboards,
    component: (_, group) =>
      inProjects(
        group,
        (key) => productPath`/rest/api/3/project/${key}/component?componentSource=jira`,
      ),
    version: (_, group) =>
      inProjects(group, (key) => productPath`/rest/api/3/project/${key}/version?orderBy=sequence`),
  }

  const kinds = [...new Set(refs.map(({ kind }) => kind))]
  const readable = await Promise.all(
    kinds.map(async (kind) => {
      const group = refs.filter((ref) => ref.kind === kind)
      const ids = [...new Set(group.map(({ id }) => id))]
      return (await readers[kind](ids, group)).map((id) => `${kind}/${id}`)
    }),
  )
  return readable.flat()
}
