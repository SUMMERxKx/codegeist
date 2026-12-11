# 0002 Get started in chunk C0

Status: accepted, 2026-12-11

## Context

The plan's C0 check is "Jira settings, Apps, Handover in the left menu, then Get started, showing five readiness lines". Jira only lists a regular `jira:adminPage` in the Apps sidebar. The Get started entry (`useAsGetStarted: true`) is opened from Manage apps and never appears in the sidebar. Home, the regular page's real content, is built in a later chunk. The frontend design (frontend.html, Get started) shows six readiness rows: the plan's five and "Database is set up".

## Decision

- Two `jira:adminPage` entries share one UI Kit resource, the Get started screen: `handover-home` (sidebar, titled Handover) and `handover-get-started` (the Get started button). When Home is built, `handover-home` gets its own resource.
- The screen shows six rows: Jira admin, Confluence, Teamwork Graph, other active people, service projects, and the database.
- The Jira admin row is the access check itself. Every resolver call checks Administer Jira as the caller (`shared/pipeline.ts`), so the row is green when the call is allowed, and is the only row shown, amber, when it is refused. The backend never reports a check it did not run.

## Consequences

Until Home exists, both entries show the same screen. A non-admin who crafts a call gets `NOT_ALLOWED` and learns nothing about the site.
