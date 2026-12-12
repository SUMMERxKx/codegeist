# 0009 A handover closes when it finishes or is cancelled

Status: accepted, 2026-12-12

## Context

Starting a handover writes the leaver's account id to `handover.open_leaver_account_id`, whose unique key keeps one open handover per leaver ([ADR 0003](0003-schema-change-1-in-create-table.md)). Database v2 and backend v3 say closing or deleting a handover sets that column back to empty. Up to version 4.3.0 nothing did. A leaver therefore stayed open for good, even after their handover was applied:

- they were refused as a successor ("That person has a handover of their own");
- starting a handover for them again only reopened the old one.

## Decision

### Two closed statuses

`done` and `cancelled` are closed. Closing sets the status and empties `open_leaver_account_id` in one UPDATE, guarded on the status it closes from (`HandoversPort.close`). Once their handover is closed, the leaver:

- can be picked as a successor;
- gets a new handover, with the next number, when one is started for them.

### Finished

The apply slice that moves the last item closes the handover as `done`.

**Retry items not moved** still works on a closed handover. It moves `done` back to `applying` without taking the leaver back, and the last slice closes the handover again. A new handover for the same leaver can be started meanwhile. Each item's owner is read live before it moves, and an item that is no longer the leaver's is left alone, so no item is moved by both.

### Cancelled

**Cancel handover** is offered on the plan while it is `scanning`, `preparing` or `waiting`, behind a confirm dialog that says nothing has moved and nothing will.

- It is not offered once applying starts, because by then some items may have moved. An applying handover is finished with Continue and Retry instead.
- Cancelling takes the leases of the scan, suggestion and check steps (`holdSteps`), so no slice is part way through. While one is running, nothing is cancelled and the dialog says to try again.
- An approval at the same moment loses or wins on the guarded status. The other side gets a conflict.
- The steps keep their saved places and the items stay. The cancelled plan is a read-only record of how far it got.
- Nothing in Jira or Confluence changes.
- The cancel is logged in `action_log` as `cancel`, with who did it.

A cancelled handover refuses every action: scan, Scan again, suggestions, edits, submit, the check, approve and apply. Scan again is now refused outside `preparing`, the only status the screen offers it in. Before, it reset the steps' places whatever the status.

Both closed statuses show on the plan and in All handovers: Done, and a grey Cancelled lozenge.

### Handovers applied on 4.3.0

Version 4.3.0 finished handovers without emptying the column. This is not repaired with a data migration: the migration list only adds tables and columns (a test enforces it), and Forge's runner sends each step as DDL.

Instead, the repository ignores a closed handover when it looks for a leaver's open one. A start lets go of a closed handover still holding the leaver before it inserts the new one.

## Not here

- Deleting a handover record (the design's Delete, with a `deleting` status and a confirm that says the owners stay).
- The frozen status, for a leaver whose account is deleted, and emptying the column when Atlassian reports the account closed.
- Undo.
- Scoping a plan to the sample. Neither backend v3 nor frontend v2 offers a way to limit a plan to some objects, so the admin still unticks the rows that are not part of the sample.

## Consequences

A leaver is held only while their handover can still move something. Ending a handover never touches Jira or Confluence, and a cancelled plan remains as a record of what was found and chosen.
