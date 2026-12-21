import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { refusedHints } from './forge-sql-policy'

const src = join(import.meta.dirname, '..', '..', '..', 'src')

const sources = (readdirSync(src, { recursive: true }) as string[])
  .filter((file) => /\.tsx?$/.test(file))
  .map((file) => ({ file, text: readFileSync(join(src, file), 'utf8') }))

// From the Mac live test on development 4.11.0 (2026-12-21): Forge SQL refused the LEADING hint,
// so every handover being prepared failed to open.
describe('optimizer hints Forge SQL accepts', () => {
  test('the hint Forge refused on the development site is caught', () => {
    expect(
      refusedHints('SELECT /*+ LEADING(sample, kind, item), INL_JOIN(item) */ 1 AS found'),
    ).toEqual(['LEADING'])
    expect(refusedHints('SELECT /*+ STRAIGHT_JOIN() */ 1')).toEqual(['STRAIGHT_JOIN'])
    expect(refusedHints('SELECT /*+ INL_JOIN(item) */ 1')).toEqual([])
  })

  test('no query in the app carries a hint Forge SQL refuses', () => {
    const hinted = sources.filter(({ text }) => text.includes('/*+'))
    expect(hinted.length).toBeGreaterThan(0)
    for (const { file, text } of hinted) expect(refusedHints(text), file).toEqual([])
  })
})
