# 0008 Review, a fresh sweep, then apply from the admin's screen as the admin

Status: accepted, 2026-12-11. The Review controls are extended by [ADR 0016](0016-rehearsal-plan-and-page-links.md). Comparing `action_log` counts at approval is replaced by [ADR 0018](0018-one-hold-on-the-plan.md). How bulk changes and log entries are saved is amended by [ADR 0019](0019-writes-that-survive-a-lost-call.md).

## Context

C4 lets the admin confirm the plan and move what the leaver owns (backend v3 and frontend v2, chunk C4). Gate A (2026-12-11) tried the transfer calls on the development site, as the admin with `asUser()` and as the app with `asApp()`:

- As the admin, every call worked and read back correctly:
  - filter search with `overrideSharePermissions`: 200;
  - `PUT /rest/api/3/filter/{id}/owner`: 204;
  - dashboard `bulk/edit` `changeOwner` with `extendAdminPermissions: true`: 200, `entityErrors: {}`;
  - Confluence v2 `PUT /wiki/api/v2/pages/{id}` with `ownerId`: 200.

  A board on a moved filter kept working.
- As the app, filter search failed with 400 ("You don't have permissions to use the overrideSharePermissions flag") and the dashboard change failed with 403. Only the page moved.
- Private dashboards are not returned by dashboard search, even for an admin.
- CQL's `creator` is the page's original author, so pages are matched by owner.
- Each page owner change writes a new page version.
- Two accounts on the site shared a display name.
- The UI Kit user picker showed a renamed person's old name for more than ten minutes.

## Decision

### Review

- Each row has a successor, a note (up to 1000 characters) and an Include box. Checklist rows take a note but no successor.
- A default successor fills the rows without a choice, or every row still to move. It is kept on the handover (`handover.default_successor`).
- Successors are picked from a Select of active people. It is not the UI Kit user picker, which showed stale names in Gate A. Each person is labelled with their name and email, or their account id when Jira hides the email, because two people can share a name.
- A pick is checked as soon as it is made, with C3's successor checks ([ADR 0007](0007-suggestions.md)). A refused pick is not saved, and the row says why.
- Every human change writes one `action_log` row: `choose`, `include`, `exclude`, `note` or `default`, with who made it and, for a choice, from whom to whom.

### The flow

`preparing` → Submit → `waiting` → fresh sweep → Approve → `applying` → `done`.

- Submitting locks the plan. While it waits, only rows that need a successor can be changed: new rows, and rows whose successor no longer passes the checks. Send back reopens it for editing.
- The fresh sweep is one step (`phase = approve`, `step = preview`) run by the step runner ([ADR 0004](0004-long-jobs-in-short-slices.md)). It runs as the admin who will approve, and starts over if another admin opens the plan. It runs in two stages:
  1. **Find.** C2's twelve searches run again. Anything new is added as a row that needs a successor, and counted as new since the scan.
  2. **Check.** Each row is read live and marked:
     - **changed**: someone else owns it now, so it is skipped;
     - **not visible**: it is gone or hidden from this admin, and goes on the checklist, never counted as moved;
     - **archived**: also goes on the checklist;
     - **not allowed**: this admin may not change it;
     - **fix needed**: the successor fails the checks.

  A search the admin cannot run is named, never read as finding nothing.
- Approve needs three things:
  - the sweep finished, run by the same admin;
  - no row still needing a successor;
  - the plan unchanged since the admin loaded it. The screen sends the number of `action_log` rows it saw; a different number is a conflict, and the plan reloads.

### Apply

- Apply is one step (`phase = apply`) run from the admin's open screen, ten items a slice. It goes kind by kind: project leads, component leads, filters, dashboards, work items, then pages. Closing the tab loses nothing: Continue resumes from the saved cursor.
- For each item:
  1. check the successor again;
  2. read the item live;
  3. decide:
     - the successor already owns it: moved, no write;
     - the leaver owns it: move it;
     - anyone else owns it: changed, skipped;
  4. write;
  5. read it back. A write Jira accepted but did not keep is "not moved".

  A Confluence version clash (409) reads the page again and writes once more.
- Work items move in batches of up to 50 with the same successor:
  - one `POST /rest/api/3/bulk/issues/fields`, then the task is polled in later slices;
  - the assignees are read again with `reconcileIssues`;
  - a work item the task names as failed is "refused"; any other still with the leaver is "not moved".
- How the product's answer is recorded:

  | Answer | Effect |
  |---|---|
  | 429, 5xx | The step pauses, and the item is tried again |
  | 404 | Not visible, goes on the checklist |
  | 401, 403 | Not allowed, goes on the checklist |
  | 400 | Refused, not moved |
  | Anything else | Not moved, with the code |

  Each outcome writes an `action_log` row with the admin, the owner before, the successor and the result.
- Retry items not moved resets the failed rows and resumes applying. It does nothing while another tab is applying.
- Every call runs as the admin who clicked, through `asUser()`. An ESLint rule forbids `asApp` anywhere in `src`, and a test checks that no source names it.

### What moves, and what does not

| Item | How it moves | Read back from | Basis |
|---|---|---|---|
| Filter | `PUT /rest/api/3/filter/{id}/owner` | `GET /rest/api/3/filter/{id}?overrideSharePermissions=true` | Gate A: 204 as the admin, 400 as the app |
| Dashboard | `PUT /rest/api/3/dashboard/bulk/edit`, `changeOwner`, `extendAdminPermissions: true` | `GET /rest/api/3/dashboard/{id}` | Gate A: 200 with `entityErrors: {}` as the admin, 403 as the app |
| Confluence page | `PUT /wiki/api/v2/pages/{id}` with `ownerId`, same title and body, next version, message "Owner changed by Handover" | `GET /wiki/api/v2/pages/{id}?body-format=storage&include-operations=true` | Gate A: 200. Found by CQL `owner`, the current owner |
| Work item | `POST /rest/api/3/bulk/issues/fields` (assignee) | `GET /rest/api/3/bulk/queue/{taskId}`, then `GET /rest/api/3/search/jql` with `reconcileIssues` | Backend v3 |
| Component lead | `PUT /rest/api/3/component/{id}` with `leadAccountId` | `GET /rest/api/3/component/{id}` | Backend v3 |
| Project lead | `PUT /rest/api/3/project/{id}` with `leadAccountId` | `GET /rest/api/3/project/{id}` | Backend v3 |
| Private dashboard | By hand | | Gate A: not returned by search, even for an admin |
| Release driver | By hand | | No agreed call moves it |
| Board admins, filter subscriptions, automation rules, restricted Confluence content and drafts | By hand | | Not found or not movable with the agreed calls |
| Approvals, requests, blocked projects and spaces | By hand | | As in C2 |

Rows that are by hand are listed on the plan's Checklist tab with the reason and where to do it. They are never counted as moved.

## Not in C4

- Decision 7's split between a preparer and an approver. Everyone using Handover is a Jira admin, and the same admin may submit and approve.
- Undo.
- A note when sending a plan back.
- A per-site share of the rate limit across admins applying at once.
- Detecting Confluence drafts before apply. A draft is reported as not visible when it is read.
- None of the C4 calls had been run on the development site when this was written. The recordings follow Atlassian's reference and Gate A's answers.

## Consequences

An admin sees what changed since the scan and what they cannot apply before approving, and each moved item is read back. Everything moved is in `action_log` with who moved it. Nothing runs as the app, so Handover can only do what the admin could do in Jira and Confluence themselves.
