# Engineering practices

How code is written in `app/`. These rules apply to every change, however small. Most of them are checked by CI, so a pull request that breaks one does not go green.

## 1. Code explains itself, comments are rare

Names, types, small single purpose modules and tests carry the meaning. A comment is allowed only when it says something the code cannot, such as an Atlassian quirk or a platform limit.

A comment is never the source of truth. When code and a comment disagree, or a comment describes bad code, the code is fixed. Code is never reused because a comment says it is right. No TODOs and no commented out code: unfinished work is an issue.

Not this:

```ts
// skip the leaver and app accounts
const c = list.filter((x) => x.id !== l && x.t === 'atlassian')
```

This:

```ts
const successors = candidates.filter(isEligibleSuccessor(leaver))
```

with a test named `never suggests the leaver or an app account`. A comment that earns its place:

```ts
// Jira answers 404 for "cannot see" as well as for "deleted"
```

## 2. Reasons live in docs/adr

Why something is the way it is goes in an Architecture Decision Record in `docs/adr`, one short file per decision (context, decision, consequences), listed in `docs/decisions.md`. A change to a decision adds a new record and marks the old one replaced. Example: `docs/adr/0001-toolchain.md`.

## 3. No patchwork

A problem is fixed where it starts, never covered over later. A wrong value is fixed in the function that produces it, not filtered out by whoever reads it. No special case flags, no copy and tweak modules, no retry wrapped around a bug.

Example: every product answer goes through `errorForAnswer` in `platform/atlassian/product-http.ts`. A 429 becomes `RATE_LIMITED` with Jira's `Retry-After` there, once, for every flow. No feature writes its own 429 handling.

## 4. One way to do each thing

| Job | The one place |
|---|---|
| Call Jira, JSM, Confluence or Teamwork Graph | That product's port in `platform/atlassian` |
| Turn an HTTP answer into an error code | `errorForAnswer` in `platform/atlassian/product-http.ts` |
| Read or write a table | That table's repository in `platform/db`, over `SqlPort` |
| Run long work | A `StepJob` run by `runSlice` in `platform/steps`, driven from the screen by `useSteps` ([ADR 0004](adr/0004-long-jobs-in-short-slices.md)) |
| Change a plan, or move it between stages | Inside `holdPlan`, or `holdPlanForSlice` for a slice, in `platform/steps/hold-plan.ts` ([ADR 0018](adr/0018-one-hold-on-the-plan.md)) |
| Record what happened to an item | `recordOutcome` in `features/apply/record-outcome.ts`, which stores the log entry with it ([ADR 0019](adr/0019-writes-that-survive-a-lost-call.md)) |
| Change the schema | A new numbered step at the end of `platform/db/migrations.ts`. `databaseGate` starts it on the first call of the new version ([ADR 0021](adr/0021-migrations-on-the-first-call.md)) |
| Check who may call | The access check in `shared/pipeline.ts` |
| Show a stored item's title, note, link or reasons | `visibleItems` in `features/handover`, as the person reading ([ADR 0017](adr/0017-show-items-only-to-who-sees-them-now.md)) |
| Fail a call | One error type and one list of codes in `shared/errors.ts` |
| Turn a code into words | `screens/ui/messages.ts` |
| Call the backend from a screen | `callBackend` in `screens/ui/call-backend.ts` |
| Read a screen call's input | The route's `readInput`, run by `runRoute` after the access check |
| Add a backend call for a screen | A function in its feature folder, plus one route in `entry/routes.ts` with who may call it, and its name in `test/entry/routes.test.ts` |
| Add an AI tool | A function in `features/ai` that calls the screens' feature functions, one entry in `entry/ai-tools.ts` with its verb and inputs, its function in `entry/ai-actions.ts`, and its `action` module in the manifest ([ADR 0014](adr/0014-rovo-agent.md)) |

## 5. Every product call goes through one port, tested with fakes

Each product (Jira, JSM, Confluence, Teamwork Graph) has one small port: a TypeScript type listing what Handover asks of it. Features know only the port. In production the port's adapter calls Atlassian as the person using the screen. In tests a stateful fake stands in. It starts from responses recorded from a developer site and can be told to fail, so whole flows run without a live site.

```ts
test('Jira rate limiting the check is reported, not taken as a refusal', async () => {
  const { jira } = await devSite()
  jira.failNext('hasGlobalPermission', 'rate-limited')

  await expect(runRoute(adminRoute(), siteAdmin, jiraAccessCheck(jira))).resolves.toEqual({
    ok: false,
    code: 'RATE_LIMITED',
    retryAfterSeconds: 30,
  })
})
```

The tests are described in section 7.

## 6. A layout a new team learns quickly

```
app/
  manifest.yml        what Atlassian runs: modules, functions, scopes
  src/
    screens/          what people see. UI Kit only. Talks to the backend through invoke
      get-started/
      ui/             messages.ts, call-backend.ts and use-steps.ts, shared by every screen
    entry/            what the manifest calls. Thin: maps names to feature functions
      resolvers.ts
      routes.ts
      ai-actions.ts   the functions the Rovo agent's actions call
      ai-tools.ts
      jobs.ts
    features/         what Handover does, one folder per job
      access/         the access check through Jira
      setup/          readiness
      settings/       the page space and AI settings
      ai/             the Rovo agent's tools, over the same functions the screens call
      sample/         the sample footprint: plan, make, remove
    platform/         the only code that reaches Atlassian or Forge SQL
      atlassian/      one port and adapter per product, plus product-http.ts
      db/             migrations.ts, schema.ts (runs them), and one repository per table
      steps/          the step runner for long jobs
    shared/           used by entry, features and platform
      errors.ts
      pipeline.ts
  test/               mirrors src/ file for file (section 7)
    fakes/            a stateful fake per port, and devSite()
    recordings/       scrubbed responses recorded from a developer site
    screens/          the UI Kit test renderer
docs/
  adr/                one file per decision
  engineering.md      this page
```

Later chunks add `features/` folders (`handover`, `item-types`, `scan`, `suggest`, `review`, `apply`, `page`, `request`, `maintenance`) and `screens/` folders (`handover`, `request-panel`). `review` holds what the admin changes in a plan before it is approved, and `apply` holds the fresh sweep, approval and the moves.

Imports only point down: `screens` may import types from `features` and anything from `shared`, `entry` imports `features`, `features` import `platform`, and everything may import `shared`. One exported unit per file, named after the file. `features/item-types/filter/find.ts` is tested by `test/features/item-types/filter/find.test.ts`.

## 7. Tests

CI only lets code through when every test passes, so a test is the only proof a change works. Tests state behaviour in their names, and need no comments.

### What each layer tests

| Layer | What it proves | Where | Runs against |
|---|---|---|---|
| Unit | One rule in `shared` or a pure part of `features` or `platform`, such as the error envelope, product paths and the migration list | `test/<same path as src>/<file>.test.ts` | Nothing but the code |
| Contract | Each port's real adapter and its fake give the same answers and fail the same way, from the same recordings. Every adapter maps 401, 403, 404, 429 with Retry-After, and 5xx through the one error mapping | `test/platform/atlassian/<product>/<product>-port.contract.test.ts`, `test/platform/atlassian/error-mapping.test.ts` | Recorded responses |
| Flow | A feature from its entry to its answer, with every port faked, including each way it can fail | `test/features/<feature>/<file>.test.ts` | `devSite()`: stateful fakes seeded from the recordings |
| Forge glue | The code that touches Forge (`product-ports-as-user.ts`, `schema.ts`) calls Forge the right way and passes Forge's consent error on untouched | `test/platform/...` | Mocked `@forge/*` modules |
| Migration | Every step applies cleanly to an empty database and changes nothing when run again, through Forge's own migration runner. Database change 1 refuses a second open handover for one leaver | `test/platform/db/*.db.test.ts` | TiDB 8.5, the engine behind Forge SQL |
| Repository | Each repository and its in-memory fake keep the same contract: one suite, `repositories.contract.ts`, runs on the fakes in `npm test` and on the real repositories in `npm run test:db`. A unit test per repository checks how it binds values and reads rows. Both run statements the way Forge SQL does, as server-side prepared statements, where `LIMIT` and `OFFSET` take only literals, so a bound `LIMIT ?` fails in tests as it fails on the site | `test/platform/db/` | The fakes, and TiDB 8.5 |
| End to end | Continuous judge, preparer, assistant and interruption journeys through the real Forge resolver and AI entry functions, both route tables, permissions, features, step runner and repositories. Assertions check product ownership, SQL outcomes and audit records | `test/e2e/*.e2e.test.ts` | One stateful `devSite()` per journey and real TiDB migrations through the Forge migration entry and runner |
| Screen | What a screen shows for each answer the backend can give, and what its buttons do | `test/screens/<screen>/<screen>.test.tsx` | Forge's real UI Kit renderer and real `invoke`, through a stand-in bridge |
| Manifest | Scopes match [docs/scopes.md](scopes.md), and every handler, function and resource the manifest names exists | `test/manifest.test.ts` | `manifest.yml` |

Migration tests use a real TiDB because Forge SQL is TiDB, and it differs from MySQL where it matters. `AUTO_RANDOM` is TiDB syntax, and running TiDB's `INDEX IF NOT EXISTS` again adds a second index ([ADR 0003](adr/0003-schema-change-1-in-create-table.md)). A fake would hide both.

Screen tests follow how `@forge/react` tests itself. The component renders through `ForgeReconciler`, and the test reads the document UI Kit would send to Jira. They prove what the screen says and does, not how Jira draws it.

End-to-end tests replace only the four product ports and the clock. Their local Forge SQL transport sends every repository statement to TiDB as a server-side prepared statement, and the real Forge migration runner executes DDL. A fixed Forge invocation context supplies the app and environment identity; the real resolver reads the caller from the backend runtime principal. No feature, access check, repository, schema logic or route table is mocked. Each journey gets an empty database and one shared product site, kept through scan, approval, apply and subsequent reads. These tests do not prove Atlassian installation, consent, UI rendering, Rovo tool selection or live product permissions.

### Fixtures and fakes

- `test/recordings/<product>/`: responses keyed by `METHOD path`, scrubbed of names, emails and real account ids. See `test/recordings/README.md`.
- `test/fakes/fake-<repository>.ts`, `fake-clock.ts`: in-memory repositories and a clock that can tick on every reading, so tests can cut a job into slices.
- `test/fakes/fake-<product>.ts`: a stateful fake per port. It is seeded from the recordings by `<product>StateFrom`. Tests change its `state` directly, and `failNext(operation, failure)` makes the next call fail with `rate-limited`, `unavailable`, `not-allowed`, `not-visible`, `not-connected` or `consent-required`. Every later chunk adds its operations here and reuses `devSite()`.
- `test/fakes/recorded-http.ts`: the HTTP stand-in that the real adapters run on in contract tests.
- `test/screens/ui-kit.ts`: renders a screen and finds its text, components and buttons.
- `test/screens/ui-kit-bridge.ts`: `openAt(path)` opens a screen that uses the UI Kit Router at a path, and its history records where buttons navigate. `openIn(extension)` gives a screen the product context it reads with `useProductContext`, and `bridge.navigations` records where `router.navigate` sends the browser.

### Naming

- A test name is a sentence about behaviour: `a 404 means not visible to the caller, never gone`.
- `*.test.ts(x)` runs in `npm test`. `*.contract.test.ts` marks a contract suite. `*.db.test.ts` needs TiDB and runs in `npm run test:db`.
- `*.e2e.test.ts` also needs TiDB and runs separately in `npm run test:e2e`, after the database tests in CI.
- No skipped tests, no placeholders, and no tests for code that does not exist yet.

### Coverage

`npm test` fails below 95% of lines, statements and functions, or 90% of branches, in `src/shared`, `src/features` and `src/platform`. Port type files are left out because they hold only types. Code that cannot be covered is removed, not excluded.

### Running the database tests locally

The tests use `TIDB_URL`, which defaults to `mysql://root@127.0.0.1:4000`. Start TiDB with Docker:

```
docker run --rm -p 4000:4000 pingcap/tidb:v8.5.1
```

Or, without Docker, use the standalone server from `https://tiup-mirrors.pingcap.com/tidb-v8.5.1-linux-amd64.tar.gz`: run `./tidb-server -store unistore -path ""`. Then run `npm run test:db` and `npm run test:e2e`. Both accept `TIDB_URL`; concurrent workers should use separate server ports. Each test database has a random name and is dropped after its journey.

## How the rules are kept

| Rule | Check |
|---|---|
| TypeScript strict | `npm run typecheck`, in CI |
| No TODOs, no commented out code | ESLint `no-warning-comments` and `sonarjs/no-commented-code` |
| Imports only point down | ESLint `@typescript-eslint/no-restricted-imports`, one block per folder in `eslint.config.mjs` |
| Only `platform/atlassian` imports `@forge/api` | Same rule. `@forge/sql` and `@forge/events` only in `platform/db`, `@forge/resolver` only in `entry`, UI Kit only in `screens` |
| `features/maintenance` imports only `platform/db` | Same rule. The daily job never calls a product |
| Jira's retired search endpoint is never used | ESLint `no-restricted-syntax` on the old `/rest/api/3/search` path |
| Every product call runs as the person using the screen | ESLint `no-restricted-syntax` on `.asApp`, and `test/platform/atlassian/product-ports-as-user.test.ts` checks no source names it |
| One format | Prettier, checked in `npm run lint` |
| Behaviour | Vitest: `npm test` (with coverage thresholds) and `npm run test:db` (TiDB) |
| Scopes match docs/scopes.md | `test/manifest.test.ts` |
| A decision change carries its ADR | Review |

CI (`.github/workflows/ci.yml`) runs two jobs on every pull request: typecheck, lint, and tests with coverage, and in parallel the migration, repository and end-to-end tests on a TiDB service container.

## Daily commands

Run from `app/`:

| Command | What it does |
|---|---|
| `npm run check` | Typecheck, lint, and tests with coverage, the same as CI's first job |
| `npm run test:db` | The migration tests, against TiDB (section 7) |
| `npm run test:e2e` | Complete handover journeys, against TiDB and a shared fake product site (section 7) |
| `npm run format` | Format every file with Prettier |
| `npm test` | Run the tests once |
| `forge deploy -e development` | Deploy to the development environment |
| `forge install --site <site> --product jira -e development` | Install on a site, then once more with `--product confluence` |
