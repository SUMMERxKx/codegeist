# Development site

Handover's development install, and what was observed on it. Facts here come from the Forge CLI and the app's own logs. Nothing is copied from the site by hand.

## Install

| | |
|---|---|
| App | Handover, `ari:cloud:ecosystem::app/2668b3ed-7b2c-48f9-8da0-f56cb001535b` |
| Environment | development, app version 4 (4.1.0 since C3) |
| Site | `one-atlas-fjho.atlassian.net` |
| Installed in | Jira (installation `89c89ee1-d03d-4156-808a-01bf4c996547`) and Confluence (installation `40f79fd1-c994-490f-a496-b9e52d4b609c`) |
| Installed on | 2026-12-11 |

The Confluence install is what makes the "Confluence connected" row pass. Without it, Forge refuses Confluence calls made from the Jira install.

## Database

On install, the lifecycle trigger queued the migrations and the consumer applied all seven, as `forge logs` shows:

```
migrations ran [
  'v001_create_handover',
  'v002_create_item',
  'v003_create_suggestion',
  'v004_create_action_log',
  'v005_create_step_state',
  'v006_create_sample_record',
  'v007_create_key_value'
]
```

## Seeing the readiness check

Open **Jira settings → Apps → Handover → Get started** as a Jira admin. Each time the screen loads, the backend writes one line to `forge logs -e development`. It gives each row's state, reason and count, and never a name. For example:

```
{"route":"getReadiness","outcome":"ok","confluence":"ready CONNECTED 0","otherUsers":"ready FOUND 2", ...}
```

## C1: the sample and the page space

On 2026-12-11, C1 was deployed to development as version 3.0.0. Its new scopes made this a major version, and `forge install --upgrade` was run for Jira and for Confluence on this site to accept them. Both completed.

Each press of Create sample or Remove sample writes one log line per slice, with the step state and its progress, for example `{"route":"makeSample","outcome":"ok","step":"running","done":3,"total":12}`. A failed step also logs its error code, as `"code":"REFUSED"`.

## Readiness observed

The site admin opened Get started on 2026-12-11 at 21:16 UTC, on app version 3. The readiness line in `forge logs`:

```
{"route":"getReadiness","outcome":"ok","confluence":"ready CONNECTED 0","teamworkGraph":"attention FAILED PRODUCT_UNAVAILABLE","otherUsers":"ready FOUND 17","serviceProjects":"ready FOUND 11","database":"ready READY 0"}
```

| Row | Shown | What the site has |
|---|---|---|
| Jira admin | Ready | The caller passed the Administer Jira check, otherwise no rows would show |
| Confluence connected | Ready | Confluence answers Handover's calls |
| Teamwork Graph answers | Check | Failed, see below |
| Other active people | Ready | 17 other active people with Atlassian accounts |
| Service projects | Ready | 11 JSM service projects |
| Database is set up | Ready | All seven migrations applied |

Teamwork Graph refused the query, logging `You must set an operation name of the shape [company]_[operation] with company >= 3 chars and operation >= 4 chars`. The query was named `HandoverTeamsOfUser` and was sent without an operation name. It is now `handover_teamsOfUser`, sent as the operation name, and a test holds it to the gateway's rule. The row shows Ready once that change is deployed.

## C2: the scan

On 2026-12-11, main at `5bed831` (C2) was deployed to development as version 4.0.0. The new scope `search:confluence` made it a major version, acknowledged with `--approve MAJOR_VERSION_RULE`. `forge install --upgrade` was then run for Jira and for Confluence on this site, and `forge install list` shows both installations on version 4, up to date.

To see the scan, open **Apps → Handover** in Jira as a Jira admin, pick yourself under "Who is leaving?" and press **Start a handover**. What the plan should show after Create sample is in [sample-data.md](sample-data.md#what-a-scan-of-the-sample-shows). On this site the admin owns more than the sample, so the counts there are the least the plan shows, not the exact counts.

Each scan slice writes one log line with the step state and its progress, for example `{"route":"scanHandover","outcome":"ok","step":"running","done":3,"total":12}`. A failed step also logs its error code, as `"code":"REFUSED"`. Opening a plan logs the handover id, how many of the twelve searches ran, and any search not run with its reason, such as `"notSearched":["filters NOT_VISIBLE"]`. No names or titles are logged.

No scan had run on version 4 when this was written, so nothing is recorded here yet as observed. The first scan on the site also settles two answers the tests take from Atlassian's reference: that `approvals = pendingBy(accountId)` accepts an account id, and that the component list accepts `componentSource=jira`. If either search is refused, the plan names it as not searched rather than counting it as zero.

## C3: suggested successors

On 2026-12-11, main at `635289f` (C3) was deployed to development as version 4.1.0. C3 adds no scope, so it is a minor version and applies to the existing installs without an upgrade. `forge install list` shows the Jira and Confluence installations on version 4, up to date. No suggestion had run on 4.1.0 when this was written, so nothing is recorded here yet as observed.

To see suggestions from Jira and Confluence evidence:

1. With the sample made by the site admin, sign in as test account two. Comment on one sample work item and edit one sample page.
2. As the site admin, open **Apps → Handover** in Jira, open the site admin's own handover (start one if there is none) and press **Scan again**. The scan runs, then suggesting starts by itself.
3. In the Jira tab, the work item suggests test account two with the chip "Commented once · Jira". In the Confluence tab, the page suggests them with "Edited once · Confluence".

While Teamwork Graph answers "permission checks temporarily unavailable", the plan says it did not answer and the suggestions leave out shared teams. Each suggest slice logs one line with the step state and its progress, for example `{"route":"suggestHandover","outcome":"ok","step":"running","done":3,"total":12}`. A failed step also logs its error code, as `"code":"REFUSED"`.

## Create and Remove sample, first run

The owner ran them on 2026-12-11 at about 22:21Z, on version 3.1.0, as the site admin, with the pages going to Mobile Development (MD).

| Step | Seen | Cause | Fixed by |
|---|---|---|---|
| Create sample | Component, 6 work items (HAND-3 to HAND-8), the filter, the dashboard and both pages were made in Handover Test (HAND) and MD. It then stopped with "Something went wrong" at the offboarding request in Commercial Legal Service Desk (CLSD). | The request was refused with a status Handover did not map. The planner took the first service project and any request type that needed only a summary. It did not check whether the type is shown on the portal, restricted, or one the admin may raise, and a form on the type is not visible beforehand. | Request types are chosen from the first 10 service projects, among those the admin can raise. A refused request is skipped with its reason, and the rest of the sample is made. |
| Remove sample | The filter and the dashboard were deleted. Remove stopped with "You do not have permission for this". The 6 work items and the component stayed. | Deleting work items needs the Delete work items project permission, which the admin, a Jira admin outside HAND's roles, lacks. Remove stopped at the first work item and never reached the component. | A 403 on one object no longer stops the rest. Get started names what is left and what to do. |
| Kept pages | Get started did not say the two pages stay. | The kept count lived in the saved place, and the slice that kept the pages failed later, so it was never saved. | The count comes from `sample_record`. |

The logs showed only `"step":"failed"`. They now also carry the step's error code, and one line for each failed product call with its method, path, status, and the fields and message keys of the refusal, never its text.

Left on the site from this run, all still recorded in `sample_record`: HAND-3 to HAND-8, component 10116, and pages 5931009 and 5636108. Once the fixed version is deployed, Remove sample deletes the component, and the work items too once the admin has Delete work items in HAND. The pages stay, as designed.

## C4: review, preview and apply

C4 had not been deployed to development when this was written. Once it is, this applies the sample handover to test account two ([ADR 0008](../adr/0008-review-and-apply.md)):

1. As the site admin, press **Create sample** in Get started if the sample is not there. Reassigning the work items needs the admin to hold the Edit work items and Assign work items permissions in the sample's project, which a Jira admin outside the project's roles may lack (see the first sample run above); without them those rows end as not moved and stay with the admin. To see a board survive the move, make a board in Jira from the saved filter "Sample: team sprint filter" (Handover makes no board).
2. Open **Apps → Handover**, and open the site admin's own handover, or start one by picking yourself under "Who is leaving?". Wait for the scan and the suggestions to finish.
3. Under **Default successor**, search for test account two. Each person is shown with their email, or their account id when Jira hides it. Pick them, untick "Only rows without a choice", and press **Use for these rows**. Each row's Successor column now names them. A row can be changed, excluded with its Include box, or given a note.
4. Press **Submit for approval**. Handover checks every item again as you and lists anything changed, new, or not yours to apply. Press **Approve and start applying**, and keep the tab open and in front until it says Applied. If the tab closes, open the plan again and press **Continue**.
5. Check the result:
   - In Jira, the filter "Sample: team sprint filter" is owned by test account two, and the board made from it still shows the sample's work items.
   - The component "Sample Payments API" has test account two as its lead.
   - The six sample work items (`labels = handover-sample`) are assigned to test account two.
   - In Confluence, the two sample pages are owned by test account two, each with a new version "Owner changed by Handover".
   - The offboarding request stays on the checklist.

Each row then says Moved, Skipped (someone else owned it by then) or why it was not moved, and **Retry items not moved** tries those again. Every action is in `action_log`. Each apply slice writes one log line with the step state and its progress, for example `{"route":"applyHandover","outcome":"ok","step":"running","done":3,"total":11}`. Undo is not in C4: to move the sample back, start a handover for test account two with the site admin as successor.
