# Handover demo video script

Review draft. Planned edit: about 3:45, including screen pauses. The timings below are recording targets, not measured app performance. I will time a spoken read and keep the final cut under 5:00. Spoken lines also serve as captions. The voice choice is open.

## Before recording

I use only the accounts and sample described in [dev-site.md](dev-site.md): the site admin and Test Leaver, Handover Test (HAND), Mobile Development (MD), and the sample objects. In this demo the site admin is the fictional departure and Test Leaver is the successor, despite that account's name. I do not use the planned Priya or Sam story. Those accounts and that dataset are not recorded as created.

I need to prepare or confirm the following before taking footage. This list does not mean these steps have been done:

- I confirm the final demonstrated release is available from the judge's production installation link. The recorded production release has no assistant and lacks the latest rehearsal fixes. I need its release confirmation. For the assistant scene I also need the latest fixes deployed to the recording site and a passing chat retest, including a Jira item change. I do not submit footage of features judges cannot install.
- I use the development site in dev-site.md. I choose MD for handover pages. I confirm Test Leaver is active and assignable in HAND. As the admin, I need bulk-change rights and the HAND permissions to browse, edit and assign the sample work items.
- I check existing open handovers first. The recorded Rovo run left Test Leaver's HO-1 waiting for approval. An admin must resolve or cancel that plan before Test Leaver can receive work. I do not assume HO-1 is the number for this recording. I use the number the app creates.
- I check which sample objects remain and who owns them. I create or restore the sample through the existing sample workflow as needed, so the admin owns “Sample Payments API”, the work items labelled `handover-sample`, “Sample: team sprint filter”, “Sample: team dashboard”, “Sample: payments API runbook” and “Sample: team onboarding notes”. I record the starting owners. I leave unrelated site data out of the transfer.
- I sign in as Test Leaver to add a comment to a sample work item and edit “Sample: payments API runbook”. I then rescan as the admin and confirm the evidence chips actually appear. I do not stage a Teamwork Graph chip. I show its real status.
- I confirm the sample offboarding request exists. If it was not made, I create “Offboarding: Test Leaver” as the documented test request and explain that the selected leaver in this demonstration is the site admin. I need to be an agent in that service project for the internal comment. I rehearse starting or linking the admin's open handover from this panel before approval. The fresh-site rehearsal did not verify this linked path.
- I create the review note “Check with the team before changing this runbook” during the filmed edit. If I show that note being preserved outside Handover's section later, I add it under “Notes from the team” on the generated page before the final page update.
- I keep only sample rows included. A scan finds unrelated site data too. I rehearse all exclusions and successor choices. There is no undo. I plan the reset before another take and never transfer unrelated rows to improve the footage.
- I frame the recording around the fictional sample. I hide personal email addresses and unrelated records in the final footage. I use no unlicensed music. I prepare captions from the spoken lines below.

I do not need to create a board. Handover does not create one or discover which boards use a filter. I will show the filter's actual owner after transfer.

## Scene 1: The problem, 0:00 to 0:20

**On screen:** The sample filter's owner, then the sample runbook's owner. Both are the site admin before transfer. A small label says “Fictional handover using test accounts”.

**Spoken:** “When someone leaves, I need to decide who takes over their work. In Jira and Confluence, that means more than reassigning open tasks. I built Handover to bring those decisions into a plan I can review.”

**Set up first:** I have confirmed the starting owners. I do not show a broken board or a deactivated account.

**Judging focus:** Potential Impact. I name the audience and show the ownership problem.

## Scene 2: Start where the request is, 0:20 to 0:40

**On screen:** The existing test offboarding request. I open Handover, pick the site admin as the leaver, then open the plan. The caption identifies Test Leaver as the receiving account for this demo.

**Spoken:** “I am using the site admin as the person leaving, and Test Leaver as the successor. I start from the request's Handover panel. I can also start from Handover in Jira. The panel links this plan to the request.”

**Set up first:** I have rehearsed this panel path and selected the correct account. I use the actual request and handover numbers shown by the app.

**Judging focus:** Design and Presentation. I establish the test roles and the entry point.

## Scene 3: Find work and name gaps, 0:40 to 1:05

**On screen:** Real scan progress, then Jira, Confluence and Service Management tabs. I show the scan's coverage and any search it could not run. Long waits can be cut with “Scan continued” on screen.

**Spoken:** “The scan collects work and ownership roles across the products I can access. It separates transferable items from the checklist. If a search cannot run, it says so. I do not treat a refused search as finding nothing. This is not a promise to discover everything.”

**Set up first:** I have checked the sample exists and that the frame does not expose unrelated titles. I do not replace observed totals with the old plan's totals.

**Judging focus:** Technological Implementation. I show a real scan and its limits.

## Scene 4: Review evidence and choices, 1:05 to 1:35

**On screen:** A sample work item's Jira comment chip and the runbook's Confluence edit chip. I choose Test Leaver, set the default for sample rows, leave unrelated rows out and add the runbook note. I show the real Teamwork Graph status.

**Spoken:** “I can see why someone is suggested. These reasons come from a Jira comment and a Confluence edit. Shared teams can add evidence from Teamwork Graph. On this site, the graph has not answered, so the other evidence still works. I choose who takes each item, leave unrelated work out and add a note.”

**Set up first:** The comment and edit are present, suggesting has finished and the chips match what I say. I capture the exclusions without showing unrelated records.

**Judging focus:** Innovation/Idea and Design. I connect evidence to a decision a person can change.

## Scene 5: Optional assistant preparation, 1:35 to 1:55

**On screen:** Only after the production and retest gates pass, I open Ask Rovo and select Handover assistant. In Get started I show the company switch, then enable it for this take. I ask it to add the runbook note with a fresh reason, confirm Rovo's card and show the saved change. I use the actual HO number and exact sample title.

**Spoken:** “I can also ask the Handover assistant to help prepare the plan. My company must allow AI changes first. That switch starts off. I confirm this note change in Rovo. The assistant can prepare and submit. A Jira admin still approves and applies.”

**Set up first:** The latest chat retest has passed and the installed production version includes it. I leave the note empty in scene 4 for this version. My prompt names the current handover and says to add the note because the successor needs a reminder to check with the team. I restore the switch to off after the take.

**If either gate is still open:** I replace this scene with the Checklist tab and use these lines: “Some work still needs a person. Handover cannot read or change automation rules. Private dashboards may not appear in search. I keep those checks visible, alongside roles and approvals that cannot be transferred here.” I omit the agent bonus from the submitted claims until it is ready.

**Judging focus:** Technological Implementation. I show the boundary around preparation, or the manual fallback.

## Scene 6: A person approves, 1:55 to 2:20

**On screen:** Submit for approval, the fresh check under the admin's account, and the review summary. In the assistant version I also show the AI note change and its reason. I then select Approve and start applying.

**Spoken:** “Before I approve, Handover checks the plan again with my admin permissions. It looks for new items and changed owners, and checks the successors. I review the results before approving. When AI helped, I also see its logged changes and reasons here.”

**Set up first:** Every included transferable row has a valid successor. For the version without the assistant I omit the last spoken sentence and pause on the review summary.

**Judging focus:** Design and Technological Implementation. I show the approval boundary.

## Scene 7: Transfer and verify, 2:20 to 2:55

**On screen:** The handover page is written and apply progresses. I show actual result labels, then open the sample filter and runbook in their products to show Test Leaver as owner. I label any time cut “Apply continued”.

**Spoken:** “Handover writes the record, then applies the approved transfers as me. It checks ownership before each change and reads the result back. Here is the filter's new owner in Jira. Here is the runbook's new owner in Confluence. Anything refused stays visible with its reason.”

**Set up first:** I have rehearsed these transfers with the required product permissions. I show the real outcome, including any failure. I do not imply that elapsed time equals the edited scene length.

**Judging focus:** Technological Implementation and Presentation. I show the result in the source products.

## Scene 8: Leave a usable record, 2:55 to 3:30

**On screen:** The generated Confluence page, Test Leaver's section, the review note, result counts and “Still needs a human”. I show the linked request's internal comment only after confirming it exists. I add a note outside Handover's section and update the page to show it stays.

**Spoken:** “The page gives each successor their links and notes, alongside the results. This checklist is the work still needing a person. I can add team notes outside Handover's section and keep them when I update it. The linked request also keeps the page link as an internal comment when I am an agent there.”

**Set up first:** The page has finished updating. I have rehearsed note preservation and verified the internal comment. If the comment is unavailable, I omit that footage and its sentence. I keep the actual identifiers the generated page uses rather than replacing them with made-up titles.

**Judging focus:** Potential Impact and Design. I show what the successor and offboarding team can use afterwards.

## Scene 9: Close, 3:30 to 3:45

**On screen:** The finished handover with real totals, then a closing card: “Handover | Built on Atlassian Forge | Review, transfer, record”.

**Spoken:** “I built Handover on Forge to connect the ownership decision, the transfer and the record. It gives me a reviewed handover, with a clear account of what moved and what still needs a person.”

**Set up first:** I have confirmed the final cut matches the version judges can install. I choose the voice, time the read and review the captions. I record and publish only after that review.

**Judging focus:** Presentation. I close on the demonstrated result.
