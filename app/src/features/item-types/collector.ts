import type { ProductPorts } from '../../platform/atlassian/product-ports'
import type { ItemRow } from '../../platform/db/items-port'
import type { Role } from '../../shared/role'

export type SkipReason =
  'NOT_VISIBLE' | 'NOT_ALLOWED' | 'PRODUCT_NOT_CONNECTED' | 'NO_SERVICE_PROJECT'

export type Found = Pick<ItemRow, 'itemType' | 'refId' | 'title' | 'url' | 'context'>

export type Collected<Page> = { found: Found[]; next: Page | null } | { skipped: SkipReason }

// Whose items to find, and the role of the person searching: Jira lets only an admin find
// filters shared with nobody.
export type Search = { leaver: string; role: Role }

export type CollectorPorts = Pick<ProductPorts, 'jira' | 'jsm' | 'confluence'>

export type Collector<Page> = {
  first: Page
  collect: (ports: CollectorPorts, search: Search, page: Page) => Promise<Collected<Page>>
}

// Each collector only ever reads back the page it saved itself, so its page type is safe
// to forget while the scan keeps every collector's page in one cursor.
export const defineCollector = <Page>(collector: Collector<Page>): Collector<unknown> =>
  collector as unknown as Collector<unknown>
