# Submission review notes

These drafts need the entrant's own-words review before submission. This file holds evidence, release checks and recording preparation. It is not Devpost submission text.

## Open points

- Fill the personal inspiration line in description.md.
- Release main to production, then confirm that version matches the final video. Version 2.0.0, the one installed from the link today, predates the rehearsal fixes, the audit fixes and the assistant. The draft entry is in [release-notes.md](../release-notes.md).
- Confirm the assistant is in production and its latest chat fixes pass a retest, including a Jira item change, before submitting the agent bonus or using its video scene.
- Run the live test. Part 1, on the development site, decides the release. Part 2, on the rehearsal site, covers a shared team and one whole handover. A live shared-team chip has not yet been recorded. Use the graph scene's primary lines only with that footage. If the test still finds no team, use the no-team alternative. Use the unavailable alternative only if the graph request fails.
- Rehearse the correctly linked request panel, its internal comment and preservation of notes outside Handover's section.
- Prepare sample ownership, eligible successors, product permissions, evidence comments and edits, exclusions and a safe reset for later takes.
- Choose the voice, time the read, record the scenes, check the actual outcome counts and review captions. Publication and submission remain outside this task.

## Teamwork Graph evidence correction

The fresh rehearsal site answered Teamwork Graph successfully. The Get started row said “It answered, but knows no team you are in”. The production log recorded `teamworkGraph: attention NO_TEAMS 0`. That is an empty successful answer, not an outage. The plan also said it knew no team for the leaver. Only the development site recorded a failure to answer. Neither run demonstrated a shared-team reason yet.

Exact local evidence for firstmate:

- `/home/summer28k/firstMate/data/codegeist-gate-b/rehearsal-results.txt`, line 58, plus the scan and apply results later in that file.
- `/home/summer28k/firstMate/data/codegeist-gate-b/prod-logs.txt`, line 10.
- `/home/summer28k/firstMate/data/codegeist-rovo-agent/rovo-test-results.txt`, the first chat and its failures.
- [Development site notes](../demo/dev-site.md), the unavailable graph response.

The live test is outside the repository at `/home/summer28k/firstMate/data/codegeist-e2e/mac-live-test.md`. It replaces the separate graph and assistant tests. Part 2 uses Test Leaver as the leaver because the rehearsal transferred the sample to that account. Its graph block checks a sample page first so the site admin can be a candidate without depending on project assignability. That block does not submit, approve or apply anything. The last block approves and applies one handover of the sample.

## Agent evidence and retest

The first development chat exercised reads, starting and continuing a handover, a successor change and submission. It verified switch-off refusal and refusal to approve or apply. The review screen showed AI changes and reasons.

That chat also found a read question offering a write, an unsupported claim that a person owned nothing, raw IDs on cards, duplicate confirmation and a reused reason. Main changes the prompt and inputs to address these, and they were deployed to development as 4.10.0. The latest chat retest remains open and is part of the live test. The first test leaver had no Jira items, so Jira item editing still needs a live test.

## Recording preparation

I use only the accounts and sample described in [dev-site.md](../demo/dev-site.md): the site admin and Test Leaver, Handover Test (HAND), Mobile Development (MD), and the sample objects. In this demo the site admin is the fictional departure and Test Leaver is the successor, despite that account's name. I do not use the planned Priya or Sam story. Those accounts and that dataset are not recorded as created.

I need to prepare or confirm the following before taking footage. This list does not mean these steps have been done:

- I confirm the final demonstrated release is available from the judge's production installation link. The recorded production release has no assistant and lacks the latest rehearsal fixes. I need its release confirmation. For the assistant scene I also need the latest fixes deployed to the recording site and a passing chat retest, including a Jira item change. I do not submit footage of features judges cannot install.
- I use the development site in dev-site.md. I choose MD for handover pages. I confirm Test Leaver is active and assignable in HAND. As the admin, I need bulk-change rights and the HAND permissions to browse, edit and assign the sample work items.
- I check existing open handovers first. The recorded Rovo run left Test Leaver's HO-1 waiting for approval. An admin must resolve or cancel that plan before Test Leaver can receive work. I do not assume HO-1 is the number for this recording. I use the number the app creates.
- I check which sample objects remain and who owns them. I create or restore the sample through the existing sample workflow as needed, so the admin owns “Sample Payments API”, the work items labelled `handover-sample`, “Sample: team sprint filter”, “Sample: team dashboard”, “Sample: payments API runbook” and “Sample: team onboarding notes”. If something of mine already has one of these names, the sample's own carries its reference after the name, such as “Sample: team sprint filter (handover-sample-…)”. I film the one Get started made. I record the starting owners. I leave unrelated site data out of the transfer.
- I sign in as Test Leaver to add a comment to a sample work item and edit “Sample: payments API runbook”. I then rescan as the admin and confirm the evidence chips actually appear. I do not stage a Teamwork Graph chip. I show its real status.
- I confirm the sample offboarding request exists. It is called “Offboarding: (the admin's name) (handover-sample-…)”, and the reference at the end is normal. If it was not made, I create “Offboarding: Test Leaver” as the documented test request and explain that the selected leaver in this demonstration is the site admin. I need to be an agent in that service project for the internal comment. I rehearse starting or linking the admin's open handover from this panel before approval. The fresh-site rehearsal did not verify this linked path.
- I create the review note “Check with the team before changing this runbook” during the filmed edit. If I show that note being preserved outside Handover's section later, I add it under “Notes from the team” on the generated page before the final page update.
- I press **Include sample rows only** while the plan is editable, check its included/excluded/changed counts and review the remaining included rows. It matches recorded IDs across all tabs and pages, so renamed samples remain samples and look-alike titles do not. A scan finds unrelated site data too. I rehearse this selection and the successor choices. There is no undo. I plan the reset before another take and never transfer unrelated rows to improve the footage.
- I frame the recording around the fictional sample. I hide personal email addresses and unrelated records in the final footage. I use no unlicensed music. I prepare captions from the spoken lines in [the video script](../demo/video-script.md).

I do not need to create a board. Handover does not create one or discover which boards use a filter. I will show the filter's actual owner after transfer.

### Graph scene

Keep the main demonstration's site and ownership flow clear. If only the rehearsal site produces a shared-team chip, use a separately labelled insert, “Rehearsal site: team evidence”, in scene 4. Do not imply the development site returned that chip. Use the same documented test accounts and sample titles. After the graph test, its own handover is cancelled and stays as a record, so capture or revisit that record without applying it. Check the exact matching row and candidate against the test results.

The graph has answered on the rehearsal site, so the video must not use the unavailable wording merely because the development site failed earlier. A missing team and a failed request have different alternative lines in the script.

### Assistant scene

Use scene 5's assistant version only after its production and retest gates pass. Leave the note empty in scene 4 for this version. Open Ask Rovo, select Handover assistant and show the company switch before enabling it for the take. Ask for the runbook note using the current HO number and exact title, with a fresh reason that the successor needs a reminder to check with the team. Confirm Rovo's card and show the saved change. Restore the switch to off afterwards.

Otherwise use scene 5's checklist version and omit the agent bonus until it is ready. In scene 6 omit the AI sentence if the assistant was not used. In scene 8 omit the internal-comment sentence if the comment is not present.

### Timing and captions

The scene timings are editorial targets totaling about 3:45. They are not performance measurements. Time a spoken read and the final edit. Keep the final video under 5:00. The spoken lines serve as captions. Label cuts through scan or apply waits so the edited duration is not presented as elapsed time.

## Audit fixes in main

An independent audit of main found eight faults. All are fixed in main, and none of the fixes is in production yet.

- Stored titles, notes and reasons are shown only to someone who can see the item in Jira or Confluence at that moment. The rest are counted ([ADR 0017](../adr/0017-show-items-only-to-who-sees-them-now.md)).
- A change that began before an approval cannot land after it ([ADR 0018](../adr/0018-one-hold-on-the-plan.md)).
- A bulk reassignment with a lost answer is not sent twice, and a move keeps its log entry when the call stops ([ADR 0019](../adr/0019-writes-that-survive-a-lost-call.md)).
- The sample never takes over or deletes something it cannot prove it made ([ADR 0020](../adr/0020-sample-objects-carry-a-reference.md)).
- The page and the review show every successor, the assistant finds every open handover, and graph error text stays out of the logs.

One limit stays. Jira has no way to change an owner only if it is still the expected one. If someone changes the owner in the moment between Handover's last read and its write, Handover's write wins. I do not claim otherwise in the submission.

## Repository evidence

### description.md

I checked this draft against [the decisions](../decisions.md), [review and apply](../adr/0008-review-and-apply.md), [the handover page](../adr/0010-handover-page.md), [preparers and approvers](../adr/0012-preparer-and-approver.md) and [release notes](../release-notes.md). The recorded fresh-site rehearsal verified the core flow and product read-backs. It did not verify the correctly linked request-panel path or a populated Teamwork Graph membership response. The empty team lookup did succeed. I still need those distinctions to match the final video.

### technology.md

I checked the module list against the manifest and the product behavior against [the adapters](../../app/src/platform/atlassian/product-ports-as-user.ts), [scope table](../scopes.md) and [decisions](../decisions.md). [Release notes](../release-notes.md) record the production install rehearsal. The core installation, scan, review, approval, apply and Confluence page were exercised there. Agent behavior has separate development chat evidence and open checks in [the agent draft](bonus-agents.md).

### bonus-teamwork-graph.md

I checked the queries and read bounds in [the graph adapter](../../app/src/platform/atlassian/graph/graph-adapter.ts) and [team evidence](../../app/src/features/suggest/team-evidence.ts). The [scoring code](../../app/src/features/suggest/reasons.ts) and [suggestions decision](../adr/0007-suggestions.md) define the signal. [Development notes](../demo/dev-site.md) record the unavailable graph response. The fresh-site install rehearsal received an empty successful team response and exercised the fallback, rather than a live shared-team suggestion. A live shared-team chip still needs to be recorded to demonstrate that branch.

### bonus-agents.md

I checked this draft against [the manifest](../../app/manifest.yml), [AI routes](../../app/src/entry/ai-tools.ts), [the shared permission pipeline](../../app/src/shared/pipeline.ts) and [the agent decision and first-chat fixes](../adr/0014-rovo-agent.md). [Development notes](../demo/dev-site.md) record the chat run. [Release notes](../release-notes.md) identify what the production installation currently contains. I must check both records again before removing the opening note.

## Rehearsal leftovers: what main does

The plan now offers **Include sample rows only** when editable rows match the sample’s recorded object IDs. One backend call pages through all three products, changes the rows in batches and logs each change. It holds the plan while it does, so nobody can submit or approve it in the middle. A preparer sees and changes only their own visible rows. The answer reports sample rows included, other rows excluded and how many changed. It does not change Jira or Confluence. New items found later in the approval sweep still need review.

[ADR 0016](../adr/0016-rehearsal-plan-and-page-links.md) amends the page-link decision: dashboard links request inline Smart Links; filter links say “Open saved filter … in Jira”; component links say “Open component … in project …”. Stored filter, dashboard and component names are never copied to the page. Component names require Browse projects, which a Confluence reader may lack. The readiness badge sits above its explanation, so long Teamwork Graph text cannot squeeze “Check”.

Local feature and UI Kit screen tests cover these changes; the shared repository contract covers the recorded-ID lookup, the batched writes and the paginated item reads on fakes and TiDB. An end-to-end journey on TiDB presses the button on a plan of more than 600 rows. No scopes or production installation changed in this work. Live confirmation remains: dashboard title resolution and restricted-reader rendering for the saved dashboard URL, filter fallback wording, and the readiness layout at the recording viewport. UI Kit tests inspect the rendered component document, not Jira’s browser pixels. These checks are release/recording gates, not claims of a live test here.
