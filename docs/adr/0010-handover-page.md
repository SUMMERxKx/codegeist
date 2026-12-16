# 0010 The handover page: written before apply, kept current, and only Handover's own section is replaced

Status: accepted, 2026-12-12. The “Links, not titles” decision is replaced by [ADR 0016](0016-rehearsal-plan-and-page-links.md); its other decisions stand.

## Context

C5 writes the Confluence handover page (backend v3, Picture 6, and frontend v2, Picture 9). Handover's own rows are deleted with the app or by retention, so the page is the lasting record. People add their own notes to it, it can be moved, edited at the same moment, archived or deleted by someone else, and a write can succeed while its answer is lost. Titles stored in Handover may not be visible to every reader.

## Decision

- **One job.** Writing is one step (`phase = page`, `step = write`) run by the step runner ([ADR 0004](0004-long-jobs-in-short-slices.md)) as the admin who clicked, through `asUser()`. It has two stages: place the page, then write Handover's section. Every slice places the page first, so a page deleted between slices is noticed. Pressing the button again after a finished write starts a new write.
- **Where.** A new page goes in the space chosen in Get started (`setting:page-space`), titled `Handover HO-<number>: <leaver name>`, or `Handover HO-<number>` when the name is not kept. With no space chosen and no page yet, the step fails with `NO_PAGE_SPACE` and the plan says where to choose one. A page already written is updated wherever it is, with or without the setting.
- **Never duplicated.** The page id, link and space are saved on the handover row (`page_id`, `page_url`, `page_space_id`, already in the schema). A new page gets the page property `handover` = `{ handoverId }`. Before creating, Handover looks in the chosen space for a page with the title: one carrying this handover's property is reused; one without any property is reused only if the clicking admin owns it, which is the page left by a create whose answer was lost; any other page is left alone.
- **Moved, deleted, archived.**

  | The saved page | Handover |
  |---|---|
  | Moved to another space or parent | Updates it there, and saves its new link and space |
  | Answers 404, or is in the trash | Writes a new page in the chosen space and saves it. A 404 can also mean this admin cannot see it; the new page is then the one this admin keeps current |
  | Archived | Leaves it alone. The step fails with `REFUSED`, and the plan says it may be archived |
  | Rate limited or unavailable on read | Pauses. It is never taken as gone |

- **Only its own section.** Handover's section is an excerpt macro named `handover` that shows its body. Each write reads the live page, replaces that macro, and keeps everything before and after it byte for byte. If people removed the section, it is put back at the top and their content kept. A new page starts with the section and a "Notes from the team" heading below it.
- **Edited at the same moment.** A 409 on the write reads the page again and writes the section into the newer version once more. A second 409 fails the step with `CONFLICT`, and pressing Update tries again.
- **Content.**
  - A summary: the stage, with counts once applying or done, the leaver, the preparer, the approver (the latest `approve` row in `action_log`) and when it was written.
  - A section per successor that mentions them, with their items and each item's outcome and note. Items are read one successor at a time, up to 100 each; the rest are counted.
  - "Still needs a human": a Confluence task list with every included row to do by hand, every item not moved (not visible, archived, not allowed, refused), and the rows Handover cannot see ([ADR 0008](0008-review-and-apply.md)). Each says why and where the job is done, with a deep link to the item, or to Atlassian Administration for data security policies, and mentions the successor when there is one. Ticked rows stay ticked: a task is known again by its first link, or by its words when it has none, because Confluence renumbers task ids. At most 300 rows; past that the page points to the plan in Handover.
  - A result log: `action_log` counted by action and result.
- **Links, not titles.** No stored title is written to the page. Work items, requests, approvals and Confluence content are inline smart links, so each reader sees the title only if Jira or Confluence lets them. Filters and dashboards are plain links named by number, because a filter's name is not guarded by a link. Leads, releases and spaces are named by key and id.
- **When it is written.** Approve writes the page, then starts applying; a page that cannot be written does not hold up applying. The end of applying, and Retry, update it again. The admin can also press Write or Update handover page at any stage after the scan.
- **Scopes.** No new scope. Page properties need `read:page:confluence` and `write:page:confluence` (`GET` and `POST /wiki/api/v2/pages/{id}/properties`), and the body write is `PUT /wiki/api/v2/pages/{id}` under `write:page:confluence`.

## Not in C5

- Child pages per successor past a size (backend v3, "Split when large"). Instead each successor lists up to 100 items and the checklist up to 300 rows, which keeps the page within what Confluence shows well; the rest are counted and are on the plan.
- Updating the page every few apply slices. It is written before apply and at its end.
- A line in the page's change log for an undo, since undo is not built yet.
- None of the C5 calls had been run on the development site when this was written. To confirm there: that the named excerpt survives an edit in the Confluence editor, that inline smart links show restricted items as restricted, and whether Confluence refuses a new page whose title matches one in the trash (the step then fails with `REFUSED`).

## Consequences

The page exists before anything moves and is kept current, so an uninstall or a lapsed license mid apply still leaves a record. People can add to it without losing their notes or ticks, and pressing Update never makes a second page.
