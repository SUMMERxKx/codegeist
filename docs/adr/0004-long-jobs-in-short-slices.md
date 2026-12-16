# 0004 Long jobs run in short slices from the admin's screen

Status: accepted, 2026-12-11. [ADR 0019](0019-writes-that-survive-a-lost-call.md) adds saving the place in the middle of a slice.

## Context

Making the sample, and later scans and apply, take longer than one resolver call may run (25 seconds). Only a screen call can act as the signed in admin (backend v3, Picture 2), so a queue job cannot do the work. A closed tab, a second tab, or a crash mid call must never lose or repeat work.

## Decision

- A long job is a `StepJob` (`platform/steps/run-slice.ts`): `begin` turns the saved place into the job's cursor, and `slice` does about 8 seconds of work and answers its progress.
- `runSlice` takes a lease on the job's `step_state` row (60 seconds, a fresh owner per call), saves the place right after `begin` and again after the slice, and releases the lease when the slice ends. A second caller while a slice runs gets `busy`. A lease left by a crashed call frees itself after a minute.
- Every slice does at least one unit of work, so a slow product still makes progress.
- `RATE_LIMITED` and `PRODUCT_UNAVAILABLE` with a wait become `paused` with the time to carry on. Any other app error becomes `failed` with its code. Anything else, such as Forge's consent request, goes through untouched.
- On the screen, `useSteps` (`screens/ui/use-steps.ts`) is the only loop: it asks again at once while `running`, waits out `paused` (at most an hour per wait) and `busy`, and stops on `done` or `failed`.
- Jobs that belong to no handover, such as the sample, use `handover_id` 0 in `step_state`. Handover ids are random and never 0.

## Consequences

The step's place is saved before any product call, so a crash in the very first slice still leaves the plan for the next one. One lease per job means the sample's make and remove share one row and can never run at the same time. Closing the tab pauses the job, and opening Get started again carries on.
