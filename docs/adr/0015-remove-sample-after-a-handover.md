# 0015 Remove sample leaves what Jira refuses to delete, and carries on

Status: accepted, 2026-12-12. Replaces the last sentence of the Remove decision in [ADR 0005](0005-sample-footprint.md).

## Context

ADR 0005 let Remove sample carry on past an object it may not delete (403), and stop on a refusal for any other reason, so Try again could finish. The install rehearsal on a clean site (Gate B, 2026-12-12) followed the judge's path: make the sample, hand it to a second person, then Remove sample. Jira answered `DELETE /rest/api/3/dashboard/{id}` with 400, because only a dashboard's owner may delete it, and the handover had just made the second person its owner. Remove stopped after the offboarding request, and Try again stopped at the same dashboard, so the work items, the filter and the component were never reached. A 400 there is as lasting as a 403: pressing again cannot change it.

## Decision

- An object Jira refuses to delete, with 403 (`NOT_ALLOWED`) or with 400 or 422 (`REFUSED`), keeps its `created` row and Remove carries on with the rest. Each press of Remove sample tries it once again.
- Other failures still stop Remove with their code, so Try again carries on: rate limiting, an unavailable product, a conflict, or an unknown answer.
- Get started names a refused dashboard with why: Jira lets only its owner delete a dashboard, so after a handover its new owner deletes it. A refused filter says its new owner or a Jira admin can delete it.

## Consequences

After a handover, Remove sample deletes the request, the work items, the filter and the component, and names the dashboard it had to leave. The testing instructions say so. A refusal Handover does not foresee no longer stops Remove: it leaves that one object, named by type in Get started, and the app log carries the failed call's method, path and status.
