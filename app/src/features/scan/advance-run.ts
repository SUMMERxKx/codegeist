import type { ItemRow } from '../../platform/db/items-port'
import { AppError } from '../../shared/errors'
import type { Collected, CollectorPorts, Search, SkipReason } from '../item-types/collector'
import { itemKinds } from '../item-types/item-kinds'
import { collectors } from './collectors'
import type { ScanRun } from './scan-cursor'

// Jira and Confluence answer 404 for "cannot see" as well as for "not there", so a
// search they refuse is named as not searched, never counted as finding nothing.
const skippedErrors: readonly SkipReason[] = ['NOT_VISIBLE', 'NOT_ALLOWED', 'PRODUCT_NOT_CONNECTED']

const isSkip = (code: string): code is SkipReason =>
  (skippedErrors as readonly string[]).includes(code)

const collect = async (
  ports: CollectorPorts,
  search: Search,
  run: ScanRun,
): Promise<Collected<unknown>> => {
  try {
    return await collectors[run.collector].collect(ports, search, run.page)
  } catch (error) {
    if (error instanceof AppError && isSkip(error.code)) return { skipped: error.code }
    throw error
  }
}

export type Advanced = { run: ScanRun; found: ItemRow[] }

export const advanceRun = async (
  ports: CollectorPorts,
  search: Search,
  run: ScanRun,
): Promise<Advanced> => {
  const collected = await collect(ports, search, run)
  if ('skipped' in collected) {
    return { run: { ...run, state: 'skipped', skippedFor: collected.skipped }, found: [] }
  }
  const found = collected.found.map((item) => ({ ...item, ...itemKinds[item.itemType] }))
  return collected.next === null
    ? { run: { ...run, state: 'done', page: null }, found }
    : { run: { ...run, page: collected.next }, found }
}

export const isWaiting = (run: ScanRun) => run.state === 'waiting'
