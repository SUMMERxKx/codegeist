# 0016 Sample selection and readable page links after the install rehearsal

Status: accepted, 2026-12-16. How the button writes its rows was [changed the same day](#changed-rows-are-written-in-batches-2026-12-16). Amends the Review controls in [ADR 0008](0008-review-and-apply.md) and replaces the “Links, not titles” decision in [ADR 0010](0010-handover-page.md). Its other decisions stand.

## Context

The fresh-site rehearsal found unrelated ownership rows mixed with the sample. Excluding them individually obscured the intended test. The generated page also named filters, dashboards and components only by number. Readability must preserve 0010’s rule: no reader learns a name they could not see in Jira.

## Decision

- Offer **Include sample rows only** on an editable plan containing a row matching the sample’s recorded object ID. Match by object kind and ID, never title or label; Jira work items, requests and approvals share Jira issue IDs. Read all product pages through the existing role-filtered item repository. Reuse `editItem` for each changed Include value, including its handover access, stage checks and audit log. Excluded sample rows are included again; other visible rows are excluded. One backend call returns included, excluded and changed counts. Existing individual Include controls can revise the selection. A bounded repository lookup matches each page’s object kinds and IDs against recorded sample objects, including kept pages and removed objects still present in an older plan. No schema change is needed.
- Dashboard URLs use inline Smart Links with only the URL in storage. Atlassian documents [Jira dashboards in Confluence](https://support.atlassian.com/jira-software-cloud/docs/share-jira-dashboards-in-confluence/) and [inline view as the link title](https://support.atlassian.com/platform-experiences/docs/smart-link-view-options/). Let Jira resolve the name for each reader rather than copy the scanning admin’s name into the page.
- Keep saved filters as plain links, labelled **Open saved filter <id> in Jira**. The current [supported links documentation](https://support.atlassian.com/platform-experiences/docs/smart-links-from-jira-and-other-products/) names Jira and specific dashboard support but does not guarantee that `/issues/?filter=<id>` resolves to the saved filter’s name in inline view. Search results or a generic Jira title are insufficient. Do not store the filter name in the page as a fallback.
- Keep components as plain links, labelled **Open component <id> in project <key>**. The [Get component API](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-project-components/#api-rest-api-3-component-id-get) requires Browse projects for the containing project. A Confluence reader does not necessarily hold that permission. The writer’s ability to scan it cannot establish all readers’ access, so the stored component name remains absent. Jira shows the name after following the link when permitted.
- Existing work-item and Confluence Smart Links stay. Absolute supported URLs also request inline view; relative URLs without a site address keep clear plain labels. No new scope is needed.

Docs consulted on 2026-12-16. Atlassian’s [resolver guidance](https://support.atlassian.com/platform-experiences/docs/smart-links-from-jira-and-other-products/) says unsupported URL types, access permissions and content restrictions can prevent unfurling. The URL is the safe fallback; a stored title is never one.

## Consequences and live confirmation

The sample control changes only the plan, not product objects. A preparer never changes admin-only rows. A later scan can add unrelated rows, so the approval sweep still requires review. Each lookup is bounded to one item page, so sample history and item pagination have no single-page cutoff. The existing edit path can report an error after some rows changed, so the screen asks the user to reload before retrying; a retry skips already-correct Include values.

Dashboard name resolution is performed by Atlassian, not Handover. A live site must confirm the saved dashboard URL resolves to its title for a permitted reader and hides it from a reader without Jira access, including after permissions change. It must also confirm storage-generated inline links survive Confluence’s editor. Filter-name support remains unproven and therefore unused. Automated tests prove storage has no copied names and requests the intended link appearance, not how Atlassian’s resolver paints the links. No live site data was changed for this decision.

## Changed: rows are written in batches, 2026-12-16

The button reused `editItem` for each row. On a plan of 2,300 rows that was 16,145 SQL statements and 1,900 Jira reads in one screen call. Forge stops a screen call after 25 seconds and allows an installation 150 SQL requests a second, so a plan of a few hundred rows could stop part way and stay held for up to a minute.

Now the rows to change are written 200 at a time, each batch followed by its log entries in one statement: 79 statements for the same plan. The access check, the stage check and the hold on the plan are the same, checked once for the whole press because the hold keeps the stage from changing. Each changed row still has its own log entry. A press that stops between batches can be pressed again, and skips the rows that are already right.
