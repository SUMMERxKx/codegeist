# 0011 The request panel: a handover linked by request key, and one internal comment with the page link

Status: accepted, 2026-12-12

## Context

C6 adds the JSM request panel (frontend v2, Picture 5; backend v3, "The JSM request panel"). An admin working an offboarding request should be able to say who is leaving, start the handover without leaving the request, follow it there, and find the handover page from the request. Backend v3 dropped the v2 idea of saving the leaver's account id on the request as an issue property: Atlassian says entity properties "should not be used for storing any personal data", and deleting the app cannot erase them. On the development site the sample's offboarding request can be refused by the service project ([dev-site.md](../demo/dev-site.md)), so the panel cannot depend on the sample.

## Decision

- **Where.** A `jira:issuePanel` (`handover-request-panel`) with its own UI Kit resource and an icon in the `icons` resource. It is offered only on work items in service projects, by the display condition `projectType: service_desk` ([Forge display conditions for Jira](https://developer.atlassian.com/platform/forge/manifest-reference/display-conditions/jira/)). It still reads the request through JSM (`GET /rest/servicedeskapi/request/{key}`), so on a deleted request, or a work item that is not a request, it says Handover cannot use it. It works on any request in a service project the admin can open, not only the sample's.
- **Who.** The panel's backend calls go through the same access check as every other route: only a Jira admin. Anyone else sees a plain explanation and nothing to press.
- **The saved leaver.** Nothing is written to the request. Starting from the panel writes the request key to `handover.request_key` (already in the schema, with its index), with `source = request_panel`. The panel shows the newest handover for its request (`ORDER BY number DESC LIMIT 1` on `idx_handover_request`): the leaver by name and email, or account id when Jira hides the email, its stage, its counts, who prepares it, Open the plan, and the page link once written.
- **One open handover per leaver still holds.** Starting from a request for a leaver who already has an open handover links that handover to the request if it has none (`linkRequest`, guarded on `request_key IS NULL`). One already linked to another request stays there, and the panel names that request and offers its plan.
- **Cancelled.** A cancelled handover stays on the panel as a record, and the picker is offered again. A new start becomes the panel's handover.
- **The internal comment.** The page step gains a third stage, `note`, only for a handover linked to a request. After the page is written, as the admin who pressed the button:
  1. Handover asks Jira whether the admin is an agent on the request (`mypermissions` with `issueKey` and `SERVICEDESK_AGENT`). If not, nothing is posted, and the log says so. Jira refuses internal comments from non-agents, and the only other kind is public, so Handover never tries another way.
  2. It reads the request's internal comments (up to 500) and stops if one already holds the page link. This is what keeps a rewrite, a resumed slice or a lost answer from adding a second comment.
  3. It adds one comment with `public: false` naming the handover and the page link.

  A refused, deleted or hidden request leaves the page written and the step done, with the reason in `action_log` (`request_note`, with `not_allowed`, `not_visible` or `failed`). A rate limit or an outage pauses the step, which carries on at the comment. A page written again as a new page has a new link, so it gets one comment with that link.
- **Seen where.** The panel says whether the comment was added, or why not. The page's result log counts it.
- **Scopes.** No new scope. `GET` on the request and its comments needs `read:servicedesk-request`, the comment needs `write:servicedesk-request`, and `mypermissions` needs `read:jira-work`.

## Not in C6

- Moving a handover from one request to another, or linking one handover to two requests.
- Updating the panel while a step runs elsewhere: it reads when opened, and has Refresh.
- Running scans or apply from the panel. Open the plan does that in the Handover page.
- None of the C6 calls had been run on the development site when this was written. To confirm there: that `router.navigate` to the `handover` global page with a `path` opens the plan, that JSM answers 404 for a work item outside a service project, and that the comment body comes back with the page link as written.

## Consequences

The request is the place an IT team already works, and it now leads to the plan and the page without Handover storing anything on it. A non-agent admin gets the page but no comment, and is told so, rather than a public comment the customer would see.
