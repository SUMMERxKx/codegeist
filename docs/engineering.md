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
| Read or write a table | That table's repository in `platform/db` |
| Change the schema | A new numbered step at the end of `platform/db/migrations.ts` |
| Check who may call | The access check in `shared/pipeline.ts` |
| Fail a call | One error type and one list of codes in `shared/errors.ts` |
| Turn a code into words | `screens/ui/messages.ts` |
| Call the backend from a screen | `callBackend` in `screens/ui/call-backend.ts` |
| Add a backend call for a screen | A function in its feature folder, plus one line in `entry/resolvers.ts` |

## 5. Every product call goes through one port, tested with fakes

Each product (Jira, JSM, Confluence, Teamwork Graph) has one small port: a TypeScript type listing what Handover asks of it. Features know only the port. In production the port's adapter calls Atlassian as the person using the screen. In tests a fake replays responses recorded from a developer site and can inject failures, so whole flows run without a live site.

```ts
test('a 429 becomes RATE_LIMITED with the seconds Jira asked for', async () => {
  const jira = fakeJira(site)
  jira.http.failNext(myPermissions, { status: 429, headers: { 'Retry-After': '30' } })

  await expect(jira.hasGlobalPermission('ADMINISTER')).rejects.toMatchObject({
    code: 'RATE_LIMITED',
    retryAfterSeconds: 30,
  })
})
```

Recordings live in `app/test/recordings`, one folder per product. Before a recording is saved, names and emails are removed and account ids are replaced with made up ones. A fake never calls the network.

## 6. A layout a new team learns quickly

```
app/
  manifest.yml        what Atlassian runs: modules, functions, scopes
  src/
    screens/          what people see. UI Kit only. Talks to the backend through invoke
      get-started/
      ui/             messages.ts and call-backend.ts, shared by every screen
    entry/            what the manifest calls. Thin: maps names to feature functions
      resolvers.ts
      jobs.ts
    features/         what Handover does, one folder per job
      setup/          readiness
    platform/         the only code that reaches Atlassian or Forge SQL
      atlassian/      one port and adapter per product, plus product-http.ts
      db/             migrations.ts, schema.ts (runs them), and one repository per table
    shared/           used by entry, features and platform
      errors.ts
      pipeline.ts
  test/               mirrors src/ file for file
    fakes/            fakes for each port
    recordings/       scrubbed responses recorded from a developer site
docs/
  adr/                one file per decision
  engineering.md      this page
```

Later chunks add `features/` folders (`handover`, `item-types`, `scan`, `suggest`, `apply`, `page`, `sample`, `maintenance`) and `platform/steps`, the step runner for long jobs.

Imports only point down: `screens` may import types from `features` and anything from `shared`, `entry` imports `features`, `features` import `platform`, and everything may import `shared`. One exported unit per file, named after the file. `features/item-types/filter/find.ts` is tested by `test/features/item-types/filter/find.test.ts`.

## How the rules are kept

| Rule | Check |
|---|---|
| TypeScript strict | `npm run typecheck`, in CI |
| No TODOs, no commented out code | ESLint `no-warning-comments` and `sonarjs/no-commented-code` |
| Imports only point down | ESLint `@typescript-eslint/no-restricted-imports`, one block per folder in `eslint.config.mjs` |
| Only `platform/atlassian` imports `@forge/api` | Same rule. `@forge/sql` and `@forge/events` only in `platform/db`, `@forge/resolver` only in `entry`, UI Kit only in `screens` |
| `features/maintenance` imports only `platform/db` | Same rule. The daily job never calls a product |
| Jira's retired search endpoint is never used | ESLint `no-restricted-syntax` on the old `/rest/api/3/search` path |
| One format | Prettier, checked in `npm run lint` |
| Behaviour | Vitest, `npm test` |
| A decision change carries its ADR | Review |

CI (`.github/workflows/ci.yml`) runs typecheck, lint and tests on every pull request.

## Daily commands

Run from `app/`:

| Command | What it does |
|---|---|
| `npm run check` | Typecheck, lint and test, the same as CI |
| `npm run format` | Format every file with Prettier |
| `npm test` | Run the tests once |
| `forge deploy -e development` | Deploy to the development environment |
| `forge install --site <site> --product jira -e development` | Install on a site, then once more with `--product confluence` |
