import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { parse } from 'yaml'
import { prepareHandoversModule } from '../src/platform/atlassian/app-permission'
import { handoverPageKey } from '../src/screens/request-panel/open-plan'

type Page = { key: string; resource: string; resolver: { function: string } }

type Manifest = {
  modules: {
    function: { key: string; handler: string }[]
    consumer: { queue: string; function: string }[]
    trigger: { function: string }[]
    'jira:adminPage': Page[]
    'jira:globalPage': (Page & { displayConditions?: Record<string, unknown> })[]
    'jira:globalPermission': Record<string, unknown>[]
    'jira:issuePanel': (Page & { icon: string; displayConditions?: Record<string, unknown> })[]
  }
  resources: { key: string; path: string }[]
  permissions: { scopes: string[] }
}

const app = join(import.meta.dirname, '..')
const manifest = parse(readFileSync(join(app, 'manifest.yml'), 'utf8')) as Manifest

const pages = [
  ...manifest.modules['jira:adminPage'],
  ...manifest.modules['jira:globalPage'],
  ...manifest.modules['jira:issuePanel'],
]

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

  test('the Handover page in the Apps menu is shown only to Jira admins and preparers', () => {
    expect(manifest.modules['jira:globalPage']).toEqual([
      expect.objectContaining({
        displayConditions: {
          or: [{ canAdministerJira: true }, { hasGlobalPermission: prepareHandoversModule }],
        },
      }),
    ])
  })

  test('Prepare handovers is declared under the key the access check asks Jira about, granted to nobody at install', () => {
    expect(manifest.modules['jira:globalPermission']).toEqual([
      {
        key: prepareHandoversModule,
        name: 'Prepare handovers',
        description: expect.any(String) as unknown,
        anonymousAllowed: false,
        defaultGrants: ['none'],
      },
    ])
  })

  test('the request panel is shown only on work items in service projects', () => {
    expect(manifest.modules['jira:issuePanel']).toEqual([
      expect.objectContaining({ displayConditions: { projectType: 'service_desk' } }),
    ])
  })

  test('the request panel’s icon is a file in a declared resource', () => {
    for (const { icon } of manifest.modules['jira:issuePanel']) {
      const [, key, file] = /^resource:([^;]+);(.+)$/.exec(icon) ?? []
      const resource = manifest.resources.find((declared) => declared.key === key)
      expect(resource, icon).toBeDefined()
      expect(existsSync(join(app, String(resource?.path), String(file))), icon).toBe(true)
    }
  })

  test('the request panel opens the plan in the Handover page it names', () => {
    expect(manifest.modules['jira:globalPage'].map(({ key }) => key)).toEqual([handoverPageKey])
  })

  test('migrations are consumed from the queue that schema.ts pushes to', () => {
    expect(manifest.modules.consumer.map(({ queue }) => queue)).toEqual(['schema-migrations'])
  })
})
