# Demo data story

The sample leaver and what they own, used in the video and by judges.

## Try it on yourself: the sample Get started makes

Get started's **Create sample** makes this, owned by the admin who presses it, and records each object in `sample_record` before it is made ([ADR 0005](../adr/0005-sample-footprint.md)):

| Seq | Object | Where | Detail |
|---|---|---|---|
| 1 | Component "Sample Payments API" | The first software project the admin can create work items in | Lead is the admin |
| 2 to 7 | 6 work items | Same project | Open, assigned to the admin, labelled `handover-sample` and with their own reference |
| 8 | Filter "Sample: team sprint filter" | Same project | `labels = "handover-sample"` in that project, shared with the project |
| 9 | Dashboard "Sample: team dashboard" | Same project | Shared with the project |
| 10, 11 | Pages "Sample: payments API runbook" and "Sample: team onboarding notes" | The space chosen under "Where handover pages go" | Owned by the admin |
| 12 | Request "Offboarding: (the admin's name) (reference)" | The first service project | A request type that needs only a summary, preferring an offboarding one |

Each object carries its own reference, `handover-sample-` and 12 characters, so Handover can prove it made it ([ADR 0020](../adr/0020-sample-objects-carry-a-reference.md)). It is in the description, a label or the page body, and at the end of the request's summary. If something else on the site already has the name of the component, the filter, the dashboard or a page, the sample's own gets the reference after its name. A sample made before references existed keeps its plain names, and Remove sample still deletes it by its recorded ids.

Anything whose place is missing is skipped, and Get started says why. **Remove sample** deletes the recorded objects newest first and leaves the two pages, which the admin deletes in Confluence. No board is made, so Handover needs no board scope, and no page is deleted, so it needs no page-delete scope.

To see it: press Create sample, then open the project (search `labels = handover-sample`), its components, the filter, the dashboard, the space and the service project's queue. Press Remove sample and they are gone, except the two pages.

## What a scan of the sample shows

Open **Apps → Handover** in Jira as a Jira admin. Under "Who is leaving?", type your own name, pick yourself and press **Start a handover**. The plan opens and the scan runs by itself. The progress bar counts twelve searches.

On a site where the admin owns nothing but the sample, the finished plan shows:

| Tab | Count | Items | How it moves |
|---|---|---|---|
| Jira | 9 | 6 work items (the sample's, open and assigned to you), the filter "Sample: team sprint filter", the dashboard "Sample: team dashboard", the component "Sample Payments API" as component lead | Automatic |
| Confluence | 2 | The pages "Sample: payments API runbook" and "Sample: team onboarding notes" | Automatic |
| Service Management | 1 | The request "Offboarding: (your name) (reference)", as an open request you raised | Checklist |

The line above the tabs reads "12 items found: 11 can move automatically, 1 goes on the checklist." Anything else you own on the site, such as other open work items or projects you lead, is found too and adds to these counts. With no service project on the site, Service Management shows 0 and the plan names "Approvals waiting on them" and "Open requests they raised" as not searched, because there is no service project. No board is counted: the sample makes none, and C2 does not read boards.

Each row links to the object. Opening the handover again from **All handovers** shows the same plan without scanning again. A scan left unfinished shows **Resume scan** in the list and carries on from where it stopped.

Then start a handover for the second test account. The plan shows what that account owns. An account that owns nothing shows "Nothing found in Jira." and the same for Confluence and Service Management.

