# Handover demo video script

Planned edit: about 3:45, including screen pauses. The timings are recording targets, not measured app performance. Spoken lines also serve as captions.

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

**On screen:** A sample work item's Jira comment chip and the runbook's Confluence edit chip. I press **Include sample rows only**, show its included/excluded counts, choose Test Leaver, set the default for sample rows and add the runbook note. For team evidence, I show the recorded “Same team as the leaver · Teamwork Graph” chip beside the named suggested successor. If this insert comes from the separate graph test, I label it “Rehearsal site: team evidence”.

**Spoken:** “I can see why someone is suggested. These reasons come from a Jira comment and a Confluence edit. Here, Teamwork Graph shows a possible successor on the same team as the leaver. That adds evidence to the choice. I still decide who takes each item, leave unrelated work out and add a note.”

**Alternative spoken lines when the graph answers but finds no team:** “I can see why someone is suggested. These reasons come from a Jira comment and a Confluence edit. Teamwork Graph answered, but found no team for this leaver. The other evidence still works. I choose who takes each item, leave unrelated work out and add a note.”

**Alternative spoken lines when the graph request fails:** “I can see why someone is suggested. These reasons come from a Jira comment and a Confluence edit. Shared teams can add evidence from Teamwork Graph. On this site, the graph has not answered, so the other evidence still works. I choose who takes each item, leave unrelated work out and add a note.”

**Set up first:** The comment and edit are present, suggesting has finished and the chips match the spoken version. The team insert shows the actual candidate and item from the graph test. I capture the sample selection’s counts without showing unrelated records. On Get started, the readiness badge sits above its explanation so the full “Check” stays readable.

**Judging focus:** Innovation/Idea and Design. I connect evidence to a decision a person can change.

## Scene 5: Assistant preparation or checklist, 1:35 to 1:55

**On screen, assistant version:** I open Ask Rovo and select Handover assistant. In Get started I show the company switch, then enable it for this take. I ask it to add the runbook note with a fresh reason, confirm Rovo's card and show the saved change. I use the actual HO number and exact sample title.

**Spoken:** “I can also ask the Handover assistant to help prepare the plan. My company must allow AI changes first. That switch starts off. I confirm this note change in Rovo. The assistant can prepare and submit. A Jira admin still approves and applies.”

**Set up first:** I leave the note empty in scene 4 for the assistant version. My prompt names the current handover and says to add the note because the successor needs a reminder to check with the team. I restore the switch to off after the take.

**On screen, checklist version:** The Checklist tab.

**Spoken, checklist version:** “Some work still needs a person. Handover cannot read or change automation rules. Private dashboards may not appear in search. I keep those checks visible, alongside roles and approvals that cannot be transferred here.”

**Judging focus:** Technological Implementation. I show the boundary around preparation, or the manual fallback.

## Scene 6: A person approves, 1:55 to 2:20

**On screen:** Submit for approval, the fresh check under the admin's account, and the review summary. In the assistant version I also show the AI note change and its reason. I then select Approve and start applying.

**Spoken:** “Before I approve, Handover checks the plan again with my admin permissions. It looks for new items and changed owners, and checks the successors. I review the results before approving. When AI helped, I also see its logged changes and reasons here.”

**Set up first:** Every included transferable row has a valid successor. For the version without the assistant I omit the last spoken sentence and pause on the review summary.

**Judging focus:** Design and Technological Implementation. I show the approval boundary.

## Scene 7: Transfer and verify, 2:20 to 2:55

**On screen:** The handover page is written and apply progresses. I show actual result labels, then open the sample filter and runbook in their products to show Test Leaver as owner. I label any time cut “Apply continued”.

**Spoken:** “Handover writes the page first, then applies the approved transfers as me. It checks ownership before each change and reads the result back. Here is the filter's new owner in Jira. Here is the runbook's new owner in Confluence. Anything refused stays visible with its reason.”

**Set up first:** A space for handover pages is chosen and the page write has succeeded in this take. A failed page write does not stop the transfers, so I check the page before using the first spoken sentence. I have rehearsed these transfers with the required product permissions. I show the real outcome, including any failure. I do not imply that elapsed time equals the edited scene length.

**Judging focus:** Technological Implementation and Presentation. I show the result in the source products.

## Scene 8: Leave a usable record, 2:55 to 3:30

**On screen:** The generated Confluence page, Test Leaver's section, the review note, result counts and “Still needs a human”. I show the linked request's internal comment only after confirming it exists. I add a note outside Handover's section and update the page to show it stays.

**Spoken:** “The page gives each successor their links and notes, alongside the results. This checklist is the work still needing a person. I can add team notes outside Handover's section and keep them when I update it. The linked request also keeps the page link as an internal comment when I am an agent there.”

**Set up first:** The page has finished updating. I have rehearsed note preservation and verified the internal comment. If the comment is unavailable, I omit that footage and its sentence. I show dashboard Smart Links as rendered for this reader. Filter and component links keep descriptive words and IDs, with a project key for components; names that this reader cannot see in Jira must not appear. I keep the actual identifiers rather than replacing them with made-up titles.

**Judging focus:** Potential Impact and Design. I show what the successor and offboarding team can use afterwards.

## Scene 9: Close, 3:30 to 3:45

**On screen:** The finished handover with real totals, then a closing card: “Handover | Built on Atlassian Forge | Review, transfer, record”.

**Spoken:** “I built Handover on Forge to connect the ownership decision, the transfer and the record. It gives me a reviewed handover, with a clear account of what moved and what still needs a person.”

**Set up first:** The closing totals match the actual result. The title card and captions are ready.

**Judging focus:** Presentation. I close on the demonstrated result.
