# Handover

## Inspiration

When I was working, I kept running into the same problem whenever someone left. Their work was still in their name, and transferring everything to the right people was slow and full of issues, so things got missed. I thought a tool that does this properly would be a really cool idea, so I built Handover.

## What it does

When someone leaves, their work and ownership are scattered across Jira, Confluence and Jira Service Management. Handover brings them into a reviewed plan, transfers the supported items and leaves a record of what moved and what still needs a person.

An admin can start from Handover in Jira or from an offboarding request's Handover panel. Handover searches for the leaving person's work and ownership roles. The plan separates items it can transfer from things that need a person. If a search is refused, it names the gap instead of calling it an empty result.

A preparer can review suggested successors and the evidence behind them. Comments, page edits, project leadership and recent assignments come from Jira and Confluence. Shared team membership can add evidence from Teamwork Graph. Missing team data leaves the other evidence available.

A preparer can change a successor, set a default, leave an item out and add a note. The Prepare handovers permission lets someone prepare a plan for an admin. A Jira admin checks it again, approves it and applies it with their own permissions. Handover reads each result back and records what moved, what changed elsewhere and what could not move.

The Confluence handover page gives each successor their links and notes, up to 100 links each, with a checklist for work still needing a person. Once an admin has chosen a space for it, Handover writes the page before transfers and updates it afterwards. If the page cannot be written, the plan says so and the transfers still go ahead. Notes outside Handover's section stay in place. On a linked service request, Handover can also add the page link as an internal comment when the admin is an agent there.

Handover cannot find or transfer everything. Private dashboards, automation rules, board administration, filter subscriptions and hidden Confluence content need manual checks. Release drivers, space ownership, pending approvals and requests stay on the checklist too. Some have no supported transfer call available to Handover. Others are hidden by product permissions. Handover does not deactivate accounts or undo transfers.

## How I built it

I used Atlassian Forge, TypeScript, UI Kit and Forge SQL. The app calls Jira, Confluence, Jira Service Management and Teamwork Graph as the signed-in person. I kept the workflow and its records on Atlassian, without an external application server.

I split scans, suggestions and transfers into short steps with saved progress. Finished steps are saved, so closing a tab interrupts only the step that is running. An admin can reopen the plan and continue from there. I also built a sample that a judge can create on their own site to try the workflow.

## Challenges I ran into

I had to distinguish missing data from data the app could not read. The graph answered on the fresh rehearsal site but found no teams. On the development site it failed to answer. I made both cases visible and kept other suggestion evidence available.

Ownership can change while a plan is being prepared. I added a fresh check under the approving admin's permissions and another live read before each transfer. Handover also checks the resulting owner or assignee after the write.

The install rehearsal exposed a cleanup limit. Jira would not let the admin delete a sample dashboard after its ownership had moved. I changed cleanup to leave refused objects, explain who can remove them and carry on.

## What I learned

I learned to test the full journey on a fresh site. A working transfer call does not prove that installation, permissions, review and cleanup work together.

I also learned that the checklist is part of the result. Showing what Handover could not inspect or transfer is more useful than giving a total that hides those gaps.

## What's next for Handover

I want to test larger handovers with real teams. I would explore background processing only if it preserves the approving person's permissions and the record of each result.
