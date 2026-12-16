import { AppError } from '../../../shared/errors'
import { inBatches } from '../in-batches'
import { productPath, readJson, type ProductHttp } from '../product-http'
import type { ConfluenceReadRef } from './confluence-port'

type Answer = {
  results?: { id?: string; content?: { id: string } }[]
  _links?: { next?: string }
}

const contentPerCall = 100
const spacesPerCall = 250

const quoted = (id: string) => `"${id.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`

// Answers which of these the caller can see in Confluence now, each as kind/id. Both searches
// leave out what Confluence does not show the caller.
export const readableConfluence = async (
  http: ProductHttp,
  refs: ConfluenceReadRef[],
): Promise<string[]> => {
  const idsAt = async (first: string) => {
    const found: string[] = []
    let path = first
    for (;;) {
      const body = (await readJson(await http({ method: 'GET', path }))) as Answer
      const results = body.results ?? []
      found.push(...results.flatMap(({ id, content }) => content?.id ?? id ?? []))
      const next = body._links?.next
      if (next === undefined) return found
      const cursor = new URLSearchParams(next.split('?')[1]).get('cursor')
      if (cursor === null || results.length === 0) throw new AppError('PRODUCT_UNAVAILABLE')
      path = `${first}${productPath`&cursor=${cursor}`}`
    }
  }

  const idsOf = (kind: ConfluenceReadRef['kind']) =>
    refs.filter((ref) => ref.kind === kind).map(({ id }) => id)

  const [content, spaces] = await Promise.all([
    inBatches(idsOf('content'), contentPerCall, (ids) =>
      idsAt(
        productPath`/wiki/rest/api/search?cql=${`id IN (${ids.map(quoted).join(', ')})`}&limit=${contentPerCall}`,
      ),
    ),
    inBatches(idsOf('space'), spacesPerCall, (ids) =>
      idsAt(productPath`/wiki/api/v2/spaces?ids=${ids.join(',')}&limit=${spacesPerCall}`),
    ),
  ])
  return [...content.map((id) => `content/${id}`), ...spaces.map((id) => `space/${id}`)]
}
