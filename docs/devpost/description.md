# Handover

Review draft. I will put this into my own words before submitting. The Rovo assistant is covered separately in [bonus-agents.md](bonus-agents.md), with its release and retest checks still open.

## Inspiration

[ENTRANT TO FILL IN: In my own words, what happened that made me want to build Handover, and why it mattered to me.]

## What it does

I built Handover for the people who prepare and approve a colleague's departure. Their work is spread across Jira, Confluence and Jira Service Management. Changing an account does not decide who should take over that work.

I can start from Handover in Jira or from an offboarding request's Handover panel. It searches for the leaving person's work and ownership roles. The plan separates items it can transfer from things that need a person. If a search is refused, it says what it could not search. It does not call that an empty result.

I can review suggested successors and the evidence behind them. Comments, page edits, project leadership and recent assignments come from Jira and Confluence. Shared team membership can add evidence from Teamwork Graph when it answers. It has not returned team data on my development site, so the demonstrated suggestions use the other sources.

I can change a successor, set a default, leave an item out and add a note. A person with the Prepare handovers permission can prepare a plan for an admin. A Jira admin checks it again, approves it and applies it with their own permissions. Handover reads each result back and records what moved, what changed elsewhere and what could not move.

I get a Confluence handover page with a section for each successor and a checklist for the work still needing a person. The page is written before transfers and updated after them. Notes outside Handover's section are kept. On a linked service request, an agent can also leave the page link as an internal comment.

I do not claim to find everything. Private dashboards, automation rules, board administration, filter subscriptions and hidden Confluence content need manual checks. Release drivers, space ownership, pending approvals and requests also stay on the checklist. Some have no supported transfer call available to Handover. Others are hidden by product permissions. Handover does not deactivate accounts or undo transfers.

## How I built it

I used Atlassian Forge, TypeScript, UI Kit and Forge SQL. The app calls Jira, Confluence, Jira Service Management and Teamwork Graph as the signed-in person. I kept the workflow and its records on Atlassian, without an external application server.

I split scans, suggestions and transfers into short steps with saved progress. Closing a tab does not discard that progress. I reopen the plan and continue. I also built a sample that a judge can create on their own site to try the workflow.

## Challenges I ran into

I had to distinguish missing data from data I could not read. A refused search must stay visible as unfinished work. Teamwork Graph can be unavailable, so I made it an extra source of evidence rather than a requirement for suggestions.

Ownership can also change while a plan is being prepared. I added a fresh check under the approving admin's permissions and another live read before each transfer. A successful write response is not enough. I check the resulting owner or assignee too.

The install rehearsal exposed a cleanup limit. Jira would not let the admin delete a sample dashboard after its ownership had moved. I changed cleanup on main to leave refused objects, explain who can remove them and carry on. That fix still needs its production release confirmed.

## What I learned

I learned to test the full journey on a fresh site. A working transfer call does not prove that installation, permissions, review and cleanup work together.

I also learned that the checklist is part of the result. Showing what I could not inspect or transfer is more useful than giving a complete-looking total that hides those gaps.

## What's next for Handover

I want to finish the assistant's chat retest and confirm that judges can install the same version I demonstrate. I also want to make sample review less repetitive and test larger handovers. I would explore background processing only if it preserves the approving person's permissions and the record of each result.

## Review evidence, not submission text

I checked this draft against [the decisions](../decisions.md), [review and apply](../adr/0008-review-and-apply.md), [the handover page](../adr/0010-handover-page.md), [preparers and approvers](../adr/0012-preparer-and-approver.md) and [release notes](../release-notes.md). The recorded fresh-site rehearsal verified the core flow and product read-backs. It did not verify the correctly linked request-panel path or a successful Teamwork Graph team response. I still need those distinctions to match the final video.
