# Decisions

| Date | Decision | Choice |
|---|---|---|
| 2026-12-08 | Idea | Handover |
| 2026-12-08 | Eligibility | Eligible (BC) |
| 2026-12-11 | Toolchain | TypeScript 5.9 strict, ESLint, Prettier, Vitest, CI on every PR ([ADR 0001](adr/0001-toolchain.md)) |
| 2026-12-11 | Get started in C0 | One screen for the sidebar page and Get started, six readiness rows, the admin row is the access check ([ADR 0002](adr/0002-get-started-in-c0.md)) |
| 2026-12-11 | Database change 1 | Declared in the handover CREATE TABLE, because TiDB repeats `INDEX IF NOT EXISTS` ([ADR 0003](adr/0003-schema-change-1-in-create-table.md)) |
| 2026-12-11 | Long jobs | Short slices from the admin's screen, one lease per job in `step_state` ([ADR 0004](adr/0004-long-jobs-in-short-slices.md)) |
| 2026-12-11 | Sample footprint | Each object recorded before it is made, removed only by recorded id, pages kept ([ADR 0005](adr/0005-sample-footprint.md)) |
| 2026-12-11 | Scan | Twelve resumable searches; a search refused with 404 or 403 is named as not searched, never counted as zero ([ADR 0006](adr/0006-scan.md)) |
| 2026-12-11 | Suggestions | Up to three people an item, ranked by evidence with a chip per reason and its source; Teamwork Graph only adds the team signal; the default successor when there is no evidence ([ADR 0007](adr/0007-suggestions.md)) |
| 2026-12-11 | Review and apply | Edit, default successor, include and note per row; a fresh sweep as the approving admin before Approve; apply from the admin's screen in resumable slices, every call as that admin, each item read back and logged; what cannot move is a checklist row with the reason ([ADR 0008](adr/0008-review-and-apply.md)) |
| 2026-12-12 | Handover end states | Finishing apply or cancelling closes a handover and frees its leaver; cancel only before applying, after a confirm, keeping the plan as a record and changing nothing in Jira or Confluence ([ADR 0009](adr/0009-handover-end-states.md)) |
| 2026-12-12 | Handover page | Written before apply and after it, kept current; only Handover's named excerpt is replaced; found again by its saved id, then its property; items are links, never stored titles ([ADR 0010](adr/0010-handover-page.md)) |
| 2026-12-12 | Request panel | A `jira:issuePanel` for Jira admins; the handover is linked by `handover.request_key`, nothing saved on the request; one internal comment with the page link, only from an agent, found again before posting ([ADR 0011](adr/0011-request-panel.md)) |
| 2026-12-12 | Preparers and approvers | A `jira:globalPermission`, Prepare handovers, granted to nobody at install and checked through Jira on every call with a key built at run time; preparers start, scan, prepare and submit their own handovers, never their own as leaver; Jira admins send back with a note, change the preparer, approve and apply as themselves; preparers see admin-found items as a count ([ADR 0012](adr/0012-preparer-and-approver.md)) |
| 2026-12-12 | Production and sharing | Judges install production from a "Sharing with anyone" link, installed in both Jira and Confluence; scopes frozen at the 12 of major version 2; every production deploy recorded in release-notes.md ([ADR 0013](adr/0013-production-and-sharing.md)) |
| 2026-12-12 | Rovo agent | Handover assistant with eight actions running the screens' feature functions as the person chatting; four read, four prepare behind a company switch that is off by default; five checks on every AI write; each AI change logged as AI with its reason and listed at approval; AI never approves or applies; no `rovo:mcp` yet ([ADR 0014](adr/0014-rovo-agent.md)) |
| 2026-12-12 | Remove sample after a handover | An object Jira refuses to delete (403, 400 or 422) is left, named in Get started, and Remove carries on; other failures still stop it ([ADR 0015](adr/0015-remove-sample-after-a-handover.md)) |
