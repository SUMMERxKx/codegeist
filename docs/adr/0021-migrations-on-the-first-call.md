# 0021 The first call on a new version starts its migrations

Status: accepted, 2026-12-16.

## Context

Migrations were started by two events, the app being installed and the app being upgraded, and by an admin opening Get started. Atlassian sends the upgrade event only for a new major version: "It does not trigger on minor or patch version upgrades" ([Manage database schemas](https://developer.atlassian.com/platform/forge/storage-reference/sql-api-schema/)). A minor version is put on every installed site without anyone doing anything.

Steps v008 to v010 come in a version with no new scope, so a minor one. Every site that already had Handover would have run the new code on the old tables until an admin happened to open Get started. The sample, and saving the result of a move, use the new columns. An item could have moved in Jira with nothing recorded.

## Decision

- Every screen call and every AI action checks first that all migrations are recorded (`databaseGate` in `features/setup`). If one is missing, it queues the migrations and answers `SCHEMA_NOT_READY`: "The database is still being set up. Try again in a minute." Nothing else runs, so nothing is read from or written to Jira or Confluence for that call.
- The check runs after the permission check, so someone who may not use Handover starts nothing.
- Two calls skip it: `getReadiness`, which reports the database itself, and `getViewer`, which does not use it.
- The record is read with an ordinary query. Forge's own `migrationRunner.list()` uses the DDL endpoint, which allows 25 calls a minute for an installation.
- Several calls can queue a run at once. A run that finds nothing pending stops before any DDL, and every step is safe to run twice.

I did not add a scheduled trigger. It would leave up to an hour in which the new code meets the old tables, so the check would still be needed.

## Consequences

Each call makes one more small query. After a release with a new migration, the first person on each site is asked to try again in a minute. A transfer running at that moment stops before its next step and carries on from the saved place.
