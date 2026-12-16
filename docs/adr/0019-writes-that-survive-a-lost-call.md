# 0019 A lost call never repeats a bulk change or loses a log entry

Status: accepted, 2026-12-16. Amends [ADR 0004](0004-long-jobs-in-short-slices.md) and [ADR 0008](0008-review-and-apply.md).

## Context

A slice saved its place only at its end. If it stopped after Jira accepted a bulk reassignment, the task id was lost and the next slice sent the same change again.

An item was marked applied, then its `action_log` row was written. If the second write failed, the item was never looked at again and the move stayed out of the log for good.

## Decision

### Bulk reassignment

- `runSlice` gives a job a `checkpoint`, which saves its place in the middle of a slice. If the place cannot be saved, the slice stops before it calls the product.
- The batch is saved before Jira is asked. Jira's task id is saved before anything else is done.
- An answer that means nothing was changed (`turnedDown`: 400, 401, 403, 404, 409, 422 or 429) clears the batch. A 5xx, a timeout or a lost answer keeps it, because Jira may have accepted it.
- A batch with no task id, or whose task Jira no longer shows, is never sent again by itself. Handover reads the assignees every 15 seconds. It settles the batch once no item is still with the leaver, or five minutes after it asked. An item with its successor is applied. Any other is not moved, with the code `BULK_UNCONFIRMED`.
- Those rows can be retried by a person. Retry reads each assignee first, and only moves what is still with the leaver.
- A slice can answer `paused` with a time to come back.
- Retry reopens the handover before it resets the rows, so a retry that stops half way can be run again.

### The log entry

- The outcome and the log entry it owes are stored on the item in one statement (`item.pending_log_json`), only while the item is still `planned`.
- The entry is then copied to `action_log` under its own key (`event_key`), only if no entry has that key, and cleared from the item.
- Every apply slice first finishes the entries an earlier one left. The apply lease lets one slice run at a time, so two never copy the same entry.

## Consequences

An applied item always gets its entry, and gets one. A bulk change whose answer was lost takes up to five minutes to settle.

If Jira is still working after five minutes and a person retries, the same change can be sent again. It gives the same item to the same successor, so the result is the same.

`event_key` has no unique index. [ADR 0003](0003-schema-change-1-in-create-table.md) explains why an index cannot be added by a step that is safe to run twice. The statement's own check and the lease do that work.
