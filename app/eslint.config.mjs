import js from '@eslint/js'
import prettier from 'eslint-config-prettier'
import sonarjs from 'eslint-plugin-sonarjs'
import tseslint from 'typescript-eslint'

const folder = (path, message) => ({ regex: `(^|/)${path}(/|$)`, message })
const forgePackage = (name, message) => ({ regex: `^${name}(/|$)`, message })

const layers = ['screens', 'entry', 'features', 'platform', 'shared']

const mayImport = {
  screens: ['shared'],
  entry: ['features', 'platform', 'shared'],
  features: ['platform', 'shared'],
  platform: ['shared'],
  shared: [],
}

const upwardImports = (layer) =>
  layers
    .filter((other) => other !== layer && !mayImport[layer].includes(other))
    .map((other) => ({
      ...folder(other, `${layer}/ may not import ${other}/. Imports only point down the layers.`),
      allowTypeImports: layer === 'screens' && other === 'features',
    }))

const packageHome = {
  '@forge/api': 'platform/atlassian',
  '@forge/sql': 'platform/db',
  '@forge/events': 'platform/db',
  '@forge/resolver': 'entry',
  '@forge/react': 'screens',
  '@forge/bridge': 'screens',
  react: 'screens',
}

const misplacedPackages = (directory) =>
  Object.entries(packageHome)
    .filter(([, home]) => !directory.startsWith(home))
    .map(([name, home]) =>
      forgePackage(name, `${name} is used only in src/${home}, behind its port or module.`),
    )

const restrictImports = (directory, extraPatterns = []) => {
  const layer = directory.split('/')[0]
  return {
    files: [`src/${directory}/**/*.{ts,tsx}`],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        { patterns: [...upwardImports(layer), ...misplacedPackages(directory), ...extraPatterns] },
      ],
    },
  }
}

const maintenanceOnlyUsesTheDatabase = [
  {
    regex: '(^|/)platform/(?!db(/|$))',
    message:
      'features/maintenance may import only platform/db: the daily job never calls a product.',
  },
  {
    regex: '(^|/)features/(?!maintenance(/|$))',
    message:
      'features/maintenance may import only platform/db: the daily job never calls a product.',
  },
]

const retiredJiraSearch = 'rest[^a-z]api[^a-z][23][^a-z]search(?![^a-z?]jql)'

export default tseslint.config(
  { ignores: ['node_modules/', 'coverage/'] },
  js.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    extends: [tseslint.configs.strictTypeChecked],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    plugins: { sonarjs },
    rules: {
      'no-warning-comments': ['error', { terms: ['todo', 'fixme', 'xxx', 'hack'] }],
      'sonarjs/no-commented-code': 'error',
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
      'no-restricted-syntax': [
        'error',
        {
          selector: `Literal[value=/${retiredJiraSearch}/], TemplateElement[value.raw=/${retiredJiraSearch}/]`,
          message: 'Jira is removing the old search. Use /rest/api/3/search/jql with page tokens.',
        },
        {
          selector: "MemberExpression[property.name='asApp']",
          message:
            'Every product call runs as the person using the screen. Gate A showed the app cannot move filters or dashboards.',
        },
      ],
    },
  },
  restrictImports('screens'),
  restrictImports('entry'),
  restrictImports('features'),
  restrictImports('features/maintenance', maintenanceOnlyUsesTheDatabase),
  restrictImports('platform/atlassian'),
  restrictImports('platform/db'),
  restrictImports('platform/steps'),
  restrictImports('shared'),
  prettier,
)
