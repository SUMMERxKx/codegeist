import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { parse } from 'yaml'

type Manifest = {
  modules: {
    function: { key: string; handler: string }[]
    consumer: { queue: string; function: string }[]
    trigger: { function: string }[]
    'jira:adminPage': { resource: string; resolver: { function: string } }[]
  }
  resources: { key: string; path: string }[]
  permissions: { scopes: string[] }
}

const app = join(import.meta.dirname, '..')
const manifest = parse(readFileSync(join(app, 'manifest.yml'), 'utf8')) as Manifest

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
      ...manifest.modules['jira:adminPage'].map((page) => page.resolver.function),
    ]

    for (const key of used) expect(functions, key).toContain(key)
    for (const page of manifest.modules['jira:adminPage']) {
      expect(resources, page.resource).toContain(page.resource)
    }
    for (const { path } of manifest.resources) expect(existsSync(join(app, path)), path).toBe(true)
  })

  test('migrations are consumed from the queue that schema.ts pushes to', () => {
    expect(manifest.modules.consumer.map(({ queue }) => queue)).toEqual(['schema-migrations'])
  })
})
