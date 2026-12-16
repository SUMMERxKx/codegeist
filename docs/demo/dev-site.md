# Development site

Handover's development install, and what was observed on it. Facts here come from the Forge CLI and the app's own logs. Nothing is copied from the site by hand.

## Install

| | |
|---|---|
| App | Handover, `ari:cloud:ecosystem::app/2668b3ed-7b2c-48f9-8da0-f56cb001535b` |
| Environment | development, app version 4 (4.10.0 since the fixes after the first Rovo chat) |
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

On 2026-12-11, main at `ee465c9` (C4) was deployed to development as version 4.3.0. C4 adds no scope, so it is a minor version and applies to the existing installs without an upgrade. `forge install list` shows the Jira and Confluence installations on version 4, up to date. No handover had been applied on 4.3.0 when this was written, so nothing is recorded here yet as observed.

### Apply the sample handover to the second test account

The site admin is the leaver, and the second test account, Test Leaver, is the successor: despite its name, Test Leaver receives the items. How review, the check before approval and apply work is in [ADR 0008](../adr/0008-review-and-apply.md).

Before starting, as the site admin, in Jira:

1. Test Leaver must be an active account that can be assigned work in Handover Test (HAND), the sample's project. Otherwise Handover refuses them for the work items and the component with "That person cannot be assigned work in this project."
2. The work items move in one Jira bulk edit made as you. Jira asks for the global permission "Make bulk changes", and in HAND for Browse projects, Edit work items and Assign work items. The first sample run showed the site admin is outside HAND's roles, so add yourself to a HAND role that has them. Without them the work item rows end as not moved, each saying why.
3. To see a board survive the move, create a board from the saved filter "Sample: team sprint filter" (Boards → Create board → from an existing saved filter). Handover makes no board.

Then:

1. Open **Jira settings → Apps → Handover → Get started**. If **Create sample** can be pressed, press it and wait until the sample line lists the component, 6 work items, the filter, the dashboard and 2 pages. If it is greyed out, the sample is already made.
2. Open **Apps → Handover**. Under "Who is leaving?", pick yourself and press **Start a handover**. If you already have one, it opens instead. Wait until the scan and the suggestions finish and each tab shows its count.
3. The plan lists everything you own on the site, not only the sample, and every included row will move to Test Leaver. On a version after 4.10.0, press **Include sample rows only**, then check the rows still ticked. Before that, untick **Include** in each tab on every row that is not part of the sample, including any project you lead. The sample rows are:
   - in Jira: the component "Sample Payments API" (as component lead), the work items labelled `handover-sample`, the filter "Sample: team sprint filter" and the dashboard "Sample: team dashboard";
   - in Confluence: the pages "Sample: payments API runbook" and "Sample: team onboarding notes".

   Rows with these names left from an earlier sample run can stay included. Service Management rows are on the checklist and never move.
4. Under **Default successor**, type "Test Leaver" and pick the option that shows the second test account's email. Two accounts can share a name, so each option shows an email, or an account id when Jira hides the email. Untick "Only rows without a choice" and press **Use for these rows**. It says "The default successor now has N items", and every included row's Successor column shows Test Leaver. A refusal is explained under [If Test Leaver is refused](#if-test-leaver-is-refused).
5. The line under the default reads "N ready, 0 need a fix, M excluded, K on the checklist." A row that needs a fix says why in its Status column: fix it or exclude it.
6. Press **Submit for approval**. The plan locks and Handover checks every item again as you ("Checking every item again as you"). It then says "Nothing changed since the scan.", or lists what changed, what is new and what you cannot change.
7. Press **Approve and start applying**. Keep the tab open and in front until the **Applied** box shows. If the tab closes, open the handover again from **All handovers** and press **Continue**.

### What to check afterwards

- In Handover, the Applied box reads "N moved, 0 skipped, K on the checklist, 0 not moved", and each sample row's Status says Moved. A row not moved says why. Once the cause is fixed, **Retry items not moved** tries those rows again.
- In Jira:
  - **Filters → View all filters**: "Sample: team sprint filter" is owned by Test Leaver, and the board made from it still shows the sample's work items.
  - **Dashboards → View all dashboards**: "Sample: team dashboard" is owned by Test Leaver.
  - **HAND → Project settings → Components**: "Sample Payments API" has Test Leaver as its lead.
  - Searching `labels = handover-sample` shows every sample work item assigned to Test Leaver.
- In Confluence, each sample page shows Test Leaver as its owner, and its version history has a new version "Owner changed by Handover", made by you.
- The excluded rows and the offboarding request are unchanged.
- In `forge logs -e development`, each apply slice logs one line with the step state and its progress, such as `{"route":"applyHandover","outcome":"ok","step":"running","done":3,"total":11}`, ending with `"step":"done"`. No name or title is logged.

### If Test Leaver is refused

- "That person has a handover of their own": Test Leaver is the leaver of an open handover, for example one started to try the scan. On 4.3.0, pick another active account as the successor instead. Once [the end states](#ending-a-handover) are deployed, cancel that handover, then pick Test Leaver again.
- "That person cannot be assigned work in this project": give Test Leaver the Assignable user permission in HAND through a project role, then pick them again.

There is no undo. On 4.3.0 a handover stays open after it is applied, so the site admin cannot be picked as the successor of a handover that moves the sample back: move it back by hand in Jira and Confluence if needed. Once [the end states](#ending-a-handover) are deployed, the site admin's handover closes when the Applied box shows. The sample can then go back through a handover for Test Leaver with the site admin as successor. That plan lists everything Test Leaver owns, so untick the rows that are not part of the sample, as in step 3.

### Ending a handover

Deployed in 4.5.0 with C5; 4.3.0 had none of this. How it works is in [ADR 0009](../adr/0009-handover-end-states.md).

- A handover closes when it finishes: the Applied box says "This handover is finished and closed." Its leaver can then be picked as a successor, and starting a handover for them opens a new one with the next number. A handover applied on 4.3.0 counts as closed too.
- While a handover is scanning, being prepared or waiting for approval, its plan has **Cancel handover** next to its title. The dialog asks first. **Keep it** changes nothing. Confirming closes the handover as Cancelled. Nothing in Jira or Confluence changes, and the plan stays as a read-only record. If a scan, suggestion or check is part way through a step, nothing is cancelled and the dialog says to try again in a minute.
- A handover that is applying or done cannot be cancelled. Finish it with **Continue**, or **Retry items not moved**.
- To check: the plan and **All handovers** show a grey Cancelled lozenge. The leaver can be picked as a successor again. In `forge logs -e development`, the cancel logs `{"route":"cancelHandover","outcome":"ok","cancelled":true}`.

Each row then says Moved, Skipped (someone else owned it by then) or why it was not moved, and **Retry items not moved** tries those again. Every action is in `action_log`. Each apply slice writes one log line with the step state and its progress, for example `{"route":"applyHandover","outcome":"ok","step":"running","done":3,"total":11}`. Undo is not in C4: to move the sample back, start a handover for test account two with the site admin as successor.

## C5: the handover page

On 2026-12-12, main at `84232cc` (C5, with the C4 follow-up that ends handovers) was deployed to development as version 4.5.0. C5 adds no scope, so it is a minor version and applies to the existing installs without an upgrade. `forge install list` shows the Jira and Confluence installations on version 4, up to date. No handover page had been written on 4.5.0 when this was written, so nothing is recorded here yet as observed. To see it ([ADR 0010](../adr/0010-handover-page.md)):

1. In Get started, under **Where handover pages go**, choose a space, for example Mobile Development (MD).
2. Open **Apps → Handover** and the sample handover from C4, at any stage after its scan. Press **Write handover page**. When it finishes, the button reads **Update handover page** and **Open the handover page** links to it.
3. Open the page. Check that:
   - it is titled `Handover HO-<number>: <name>` in the chosen space;
   - the summary names the stage, the leaver and the preparer, and after approval the approver;
   - there is a "For" section per successor, mentioning them, with every item they take as a link, each note, and once applied whether it moved;
   - "Still needs a human" has a task for every Checklist row on the plan (the offboarding request, approvals, rows not moved), plus the six things Handover cannot see;
   - the result log counts what is in `action_log`.
4. Add a line under "Notes from the team", tick one checklist task, and save. Press **Update handover page**: the same page gets a new version, your line and your tick are still there, and only Handover's section changed.
5. Approving a plan writes the page before anything moves, and the end of applying updates it again.


## C6: the request panel

C6 had not been deployed to development when this was written. It adds a `jira:issuePanel` module and no scope, so it should deploy as a minor version that needs no new consent ([ADR 0011](../adr/0011-request-panel.md)). Once it is deployed:

### Which request to use

- If Create sample made the offboarding request, use it: "Offboarding: (your name)" in the service project the sample summary names. A request made by a version after 4.10.0 has a reference at the end of its name, such as "(handover-sample-…)".
- If the sample's request was refused (Get started says "No offboarding request"), use any open request in a service project where you are an agent. Raise one yourself if needed: in the service project, **Create**, any request type, summary "Offboarding: Test Leaver". The panel works on any request in a service project you can open.
- The internal comment needs you to be an agent in that service project (**Project settings → People**, the Service Desk Team role). Without it the page is still written, and the panel says the link was not added because you are not an agent.

### Steps

1. Open the request in the service project's queue as a Jira admin. In the row of app buttons under the summary, press **Handover**.
2. The panel asks "Who is leaving?". Type a name and pick the person: each option shows their email, or their account id when Jira hides it. Press **Start a handover**.
3. The panel now shows the handover: a Scanning or Preparing lozenge, `HO-<number> · <name> · <email>`, what stage it is at and, once scanned, "N items, M with a successor. Prepared by …". Press **Open the plan**: the Handover page opens at that plan.
4. Finish the handover there as in C4 and C5: review, submit, approve and apply. Approving writes the handover page first, and the end of applying updates it.
5. Back on the request, press **Refresh** in the panel. It shows Done, the outcome counts and **Open the handover page**, and says "The page link is on this request as an internal comment, seen only by agents."
6. In the request's activity, the comment is marked **Internal note**, with "The handover page for HO-<number> is in Confluence:" and the link. Press **Update handover page** in the plan again: no second comment appears.

### What to check in the logs

In `forge logs -e development`, opening the panel logs `{"route":"getRequestPanel","outcome":"ok","handoverId":…,"status":"done","note":"added"}`. Starting from it logs `"fromRequest":true`. A person who is not a Jira admin gets `"outcome":"NOT_ALLOWED"` and the panel explains that only Jira admins can use Handover there.

## The Rovo agent

On 2026-12-12, main at `7ffda17` (the Rovo agent, with C6, C7 and Gate B before it) was deployed to development as version 4.9.0. The agent adds a `rovo:agent` module, eight `action` modules and no scope, so it is a minor version and applies to the existing installs without an upgrade. `forge install list` shows the Jira and Confluence installations on version 4, up to date. The first Rovo chat on it is below ([ADR 0014](../adr/0014-rovo-agent.md)).

### Trying it

Rovo must be on for the site. In Rovo chat, choose **Handover assistant**:

1. With the switch off, as it is after install, ask **What did I inherit?**, **Which handovers are open?** and **What does Test Leaver own?** All three answer. Ask it to start a handover for Test Leaver: it says AI may not change handovers.
2. As a Jira admin, turn on **Get started → 5. AI in Rovo chat → Let AI help prepare handovers**.
3. Ask it to start a handover for Test Leaver with a reason, to continue until the plan is ready, to give one item to another person with a reason, and to submit the plan.
4. As a Jira admin, open the plan. The approval view lists the changes made through AI, each with its reason. Approve and apply only there.

### What to check in the logs

Each action writes one line to `forge logs -e development`, with no name or title in it: `{"route":"ai:handover-my-inheritance","outcome":"ok",...}`. Three things were not known before the first chat:

- **Who is asking.** The code reads the person chatting from `context.principal.accountId`. What did I inherit? is open to anyone signed in, so `"outcome":"ok"` on `ai:handover-my-inheritance` shows the account id arrived. `NOT_ALLOWED` there means it did not.
- **Acting as the person chatting.** Every product call is `asUser`. If Rovo chat asks the person to allow access before the first answer, or the logs show an authentication error, Forge wants consent first. Note which, and whether the answer came after allowing.
- **Time.** `ai:handover-continue` stops starting slices after 10 seconds and says to call it again. A Forge timeout in the logs, or a continue that never answers, means the action's time limit is shorter than that.

### First Rovo chat, observed

On 2026-12-13, from 07:09 to 07:23 UTC, the site admin went through the steps above in Rovo chat. Every action wrote its line to `forge logs -e development`:

```
07:10:31 {"route":"ai:handover-my-inheritance","outcome":"ok"}
07:10:58 {"route":"ai:handover-list-open","outcome":"ok"}
07:11:19 {"route":"ai:handover-summary","outcome":"ok"}
07:12:44 {"route":"ai:handover-start","outcome":"AI_WRITES_OFF"}
07:13:57 {"route":"ai:handover-start","outcome":"ok"}
07:14:50 {"route":"ai:handover-continue","outcome":"ok"}
07:15:12 {"route":"ai:handover-continue","outcome":"ok"}
07:15:37 {"route":"ai:handover-items","outcome":"ok"}  (three calls to 07:16:14)
07:17:56 {"route":"ai:handover-update-items","outcome":"ok"}
07:19:20 {"route":"ai:handover-submit","outcome":"ok"}
07:22:50 {"route":"ai:handover-update-items","outcome":"AI_WRITES_OFF"}
```

- `ai:handover-my-inheritance` answered `ok`, so Rovo passes the person chatting in `context.principal.accountId`.
- No consent step and no authentication error.
- Both continues finished, with no Forge timeout.
- `AI_WRITES_OFF` appears exactly where the switch was off.

The run left HO-1, for Test Leaver, waiting for approval, with the AI switch off. What the chat showed, and what changed because of it, is in [ADR 0014](../adr/0014-rovo-agent.md#changed-after-the-first-rovo-chat-2026-12-13).

