# Demo data story

The sample leaver and what they own, used in the video and by judges.

## Try it on yourself: the sample Get started makes

Get started's **Create sample** makes this, owned by the admin who presses it, and records each object in `sample_record` before it is made ([ADR 0005](../adr/0005-sample-footprint.md)):

| Seq | Object | Where | Detail |
|---|---|---|---|
| 1 | Component "Sample Payments API" | The first software project the admin can create work items in | Lead is the admin |
| 2 to 7 | 6 work items | Same project | Open, assigned to the admin, labelled `handover-sample` |
| 8 | Filter "Sample: team sprint filter" | Same project | `labels = "handover-sample"` in that project, shared with the project |
| 9 | Dashboard "Sample: team dashboard" | Same project | Shared with the project |
| 10, 11 | Pages "Sample: payments API runbook" and "Sample: team onboarding notes" | The space chosen under "Where handover pages go" | Owned by the admin |
| 12 | Request "Offboarding: (the admin's name)" | The first service project | A request type that needs only a summary, preferring an offboarding one |

Anything whose place is missing is skipped, and Get started says why. **Remove sample** deletes the recorded objects newest first and leaves the two pages, which the admin deletes in Confluence. No board is made, so Handover needs no board scope, and no page is deleted, so it needs no page-delete scope.

To see it: press Create sample, then open the project (search `labels = handover-sample`), its components, the filter, the dashboard, the space and the service project's queue. Press Remove sample and they are gone, except the two pages.
