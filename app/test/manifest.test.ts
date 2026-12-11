import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { parse } from 'yaml'

type Page = { resource: string; resolver: { function: string } }

type Manifest = {
  modules: {
    function: { key: string; handler: string }[]
    consumer: { queue: string; function: string }[]
    trigger: { function: string }[]
    'jira:adminPage': Page[]
    'jira:globalPage': (Page & { displayConditions?: Record<string, unknown> })[]
  }
  resources: { key: string; path: string }[]
  permissions: { scopes: string[] }
}

const app = join(import.meta.dirname, '..')
const manifest = parse(readFileSync(join(app, 'manifest.yml'), 'utf8')) as Manifest

const pages = [...manifest.modules['jira:adminPage'], ...manifest.modules['jira:globalPage']]

const documentedScopes = readFileSync(join(app, '..', 'docs', 'scopes.md'), 'utf8')
  .split('\n')
  .flatMap((line) => /^\| `([^`]+)` \|/.exec(line)?.[1] ?? [])

describe('manifest', () => {
  test('asks for exactly the scopes in docs/scopes.md', () => {
    expect([...manifest.permissions.scopes].sort()).toEqual([...documentedScopes].sort())
  })

  test('every function handler is an exported function in src', () => {
    for (const { handler } of manifest.modules.function) {
      const [file, name] = handler.split(/\.(?=[^.]+$)/)
      const source = readFileSync(join(app, 'src', `${String(file)}.ts`), 'utf8')
      expect(source, handler).toMatch(new RegExp(`export const ${String(name)}\\b`))
    }
  })

  test('every module points at a declared function or resource', () => {
    const functions = new Set(manifest.modules.function.map(({ key }) => key))
    const resources = new Set(manifest.resources.map(({ key }) => key))
    const used = [
      ...manifest.modules.consumer.map((consumer) => consumer.function),
      ...manifest.modules.trigger.map((trigger) => trigger.function),
      ...pages.map((page) => page.resolver.function),
    ]

    for (const key of used) expect(functions, key).toContain(key)
    for (const page of pages) {
      expect(resources, page.resource).toContain(page.resource)
    }
    for (const { path } of manifest.resources) expect(existsSync(join(app, path)), path).toBe(true)
  })

  test('the Handover page in the Apps menu is shown only to Jira admins', () => {
    expect(manifest.modules['jira:globalPage']).toEqual([
      expect.objectContaining({ displayConditions: { canAdministerJira: true } }),
    ])
  })

  test('migrations are consumed from the queue that schema.ts pushes to', () => {
    expect(manifest.modules.consumer.map(({ queue }) => queue)).toEqual(['schema-migrations'])
  })
})
