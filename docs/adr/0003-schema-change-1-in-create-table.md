# 0003 Database change 1 lives in the handover CREATE TABLE

Status: accepted, 2026-12-11

## Context

Database change 1 (backend-v3) gives `handover` an `open_leaver_account_id` column with a unique index, so only one handover per leaver can be open. The design added it as two later steps: add the column, then the index. Every migration step must be safe to run twice, because Forge's migration runner runs a step again when recording it fails.

The migration tests run every step on TiDB 8.5, the engine behind Forge SQL. There, running `CREATE UNIQUE INDEX IF NOT EXISTS` a second time only warns, then still adds a second unnamed unique index. `ALTER TABLE ... ADD INDEX IF NOT EXISTS` does the same, and TiDB does not accept `ADD UNIQUE INDEX IF NOT EXISTS`.

## Decision

No version of Handover has been released, so the column and `UNIQUE KEY uq_handover_open_leaver` are declared in `v001_create_handover`. `CREATE TABLE IF NOT EXISTS` is a true no-op when run again. No step uses `INDEX IF NOT EXISTS`, and a test enforces that.

## Consequences

A later index on an existing table needs a step that checks `information_schema.statistics` before creating it. The TiDB migration test in CI catches a step that is not safe to run twice. TiDB, like MySQL, allows any number of NULLs in a unique index, so closed handovers, whose column is set back to NULL, never collide. The test settles the design's open question on this for TiDB.
