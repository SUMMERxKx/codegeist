# 0017 A stored item is shown only to someone who can see it in Jira or Confluence now

Status: accepted, 2026-12-16. Adds a live check to "What a preparer sees" in [ADR 0012](0012-preparer-and-approver.md) and to the read answers in [ADR 0014](0014-rovo-agent.md). Their other decisions stand.

## Context

Handover stores each item's title, link, note and suggestion reasons from the scan. `found_as` records which role's scan found it, and until now that record also decided who could read it later. An independent audit showed two leaks. A filter found while shared, then made private and renamed, was still shown to the preparer under its new name, because the admin's sweep had refreshed the row. And What did I inherit? named items the person could no longer open.

The audit also found that the assistant's open handovers were filtered after the newest 50 of any status were read, so an older open one could be missing. Separately, every load of a plan being prepared read all its items to decide whether to offer Include sample rows only.

## Decision

- **One check, both doors.** `visibleItems` in `features/handover` takes stored rows and asks Jira and Confluence, as the person reading, which of them they can see now. The screens' item list, the assistant's items, What did I inherit?, the list of changes made through AI, and finding an item by title or id for an AI change all go through it. A row that fails it gives up no title, note, link or reasons.
- **`found_as` is a record, not a permission.** For a preparer it still limits which rows are listed, as ADR 0012 decided: what only an admin found stays a count until the preparer's own scan finds it, and editing follows the same rule. It is no longer enough by itself: each listed row must also pass the live check.
- **Hidden rows are counted.** Each page of items says how many rows it left out, and the plan's totals still include them. A change made through AI to a hidden item stays in the approver's list, with who and what, but without the item's title or the reason given for it.
- **Not checked is not hidden.** A rate limit, an outage or an answer Jira marks as failed makes the list unavailable with that error. Stored rows are never shown instead, and nothing is reported as zero. A refusal (401, 403 or 404) does mean not visible.
- **Asked in batches, within the 12 scopes.**

  | Items | Call |
  |---|---|
  | Work items, requests, approvals | `POST /rest/api/3/issue/bulkfetch`, 100 ids a call |
  | Projects, led or blocked | `GET /rest/api/3/project/search` by id, 50 a call |
  | Filters | `GET /rest/api/3/filter/search` by id, 200 a call; with `overrideSharePermissions` only for a Jira admin |
  | Dashboards | `GET /rest/api/3/dashboard/search`, up to 5 pages of 100, then `GET /rest/api/3/dashboard/{id}` for any not found |
  | Components, releases | Each project's component and version lists |
  | Pages and other content | `GET /wiki/rest/api/search`, CQL `id IN`, 100 ids a call |
  | Spaces, owned or blocked | `GET /wiki/api/v2/spaces` by id, 250 a call |

  Work items are not searched by JQL: Atlassian's [guidance on search errors](https://support.atlassian.com/jira/kb/how-to-handle-http-400-bad-request-errors-on-jira-search-rest-api-endpoint/) says a query naming an issue that does not exist is answered with 400, which would turn one hidden item into a failed page. Bulk fetch is documented to leave such issues out and to list only failed reads in `issueErrors`. Dashboard search has no id filter.
- **Approve and apply do not use it.** They read each item live as the admin already ([ADR 0008](0008-review-and-apply.md)), so an item hidden from that admin goes to the checklist as before.
- **Open handovers are filtered in the query.** The assistant's list reads up to 50 open ones, newest change first, and says when there are more.
- **Whether a plan holds sample rows is one query.** It starts from the recorded sample objects and looks each one up by the item table's unique key. Optimizer hints fix that order, because TiDB otherwise read every item of the handover even with no sample recorded.

## Consequences

Losing access in Jira or Confluence takes effect on the next load. Each page of items costs a few more product calls, and the list depends on those products answering. The plan itself calls them only when it lists changes made through AI.

A successor or count can still show that a hidden item exists. The handover page is unchanged: it stores links, not titles ([ADR 0010](0010-handover-page.md)).

Tests run the check against fakes and answers written from Atlassian's reference, not a live site. To confirm on one: that bulk fetch leaves out a hidden work item, that CQL by id leaves out a restricted page, and that the spaces call returns a space whose data policy blocks apps. If it does not, that row is counted instead of named.
