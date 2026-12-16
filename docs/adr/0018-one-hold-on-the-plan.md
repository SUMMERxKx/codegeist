# 0018 One hold on the plan, so the plan approved is the plan applied

Status: accepted, 2026-12-16. Amends [ADR 0008](0008-review-and-apply.md) and [ADR 0012](0012-preparer-and-approver.md).

## Context

Every edit read the handover's stage, then wrote. An edit that read `preparing` could be held up, and land after the plan had been submitted, checked and approved. Apply then gave the item to someone the admin never saw. Reading the stage a second time only makes the gap smaller. Forge SQL runs one statement at a time, so there is no transaction to put both in.

Approve compared the number of `action_log` rows with the number the screen had seen. A log entry is written after its change, so a change could be in the plan while the number was still the old one.

## Decision

- **One hold per handover.** `holdPlan` (`platform/steps/hold-plan.ts`) takes a 60 second lease on the handover's `step_state` row `('plan', 'write')`. The stage is read inside it. These all go through it: editing a row, the default successor, Sample rows only, a scan slice, scan again, a suggestion slice, submit, send back, change preparer, cancel, a check slice, check again, approve and retry. The assistant's edits use the same functions, so they do too.
- **Who waits.** A person's change waits up to 10 seconds for the hold, then is refused with `CONFLICT`. A slice never waits. It answers `busy`, and the screen asks again.
- **A revision instead of a count.** The row's `processed` column is the plan's revision. It becomes odd just before a change is written and even again just after. The plan is read without the hold: the revision first, then the rows.
- **Approve needs the exact revision the screen loaded, and an even one.** A plan read in the middle of a change, or before a later one, is a `CONFLICT`, and the plan reloads. A change refused before it writes does not move the revision, so it does not undo a review.
- **A crash in the middle of a change** leaves the revision odd. The next hold makes it even, which is a new revision, so the plan has to be loaded again before it is approved.

## Consequences

No change that began before approval can land after it. Two people changing one plan at the same moment take turns. The lease is far longer than the 25 seconds Forge lets a call run, so a call cannot outlive its hold.

The plan and its list of items are still two calls from the screen. If another admin changes a waiting plan between them, the list can be newer than the revision, and Approve is refused. If the change comes between loading the list and loading the plan again, the list can be older than the revision the screen holds.
