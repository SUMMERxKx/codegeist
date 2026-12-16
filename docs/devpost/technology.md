# How Handover meets the technology requirement

I built Handover on Atlassian Forge. Its manifest declares the runtime, modules, resources and product scopes. I used TypeScript, Forge UI Kit for the screens and Forge SQL for handovers, items, suggestions, saved progress and the action log.

| Forge module | Purpose |
|---|---|
| `jira:adminPage` | Get started, readiness, the page space, sample data and company settings |
| `jira:globalPage` | Starting a handover, reviewing the plan and following it through approval and apply |
| `jira:globalPermission` | The Prepare handovers permission, granted to nobody at installation |
| `jira:issuePanel` | Starting or linking a handover from a Jira Service Management request and showing its status |
| `sql` | The app's database |
| `trigger`, `consumer`, `function` | Installation and upgrade migrations through a queue, plus the backend functions |
| `rovo:agent`, `action` | The Handover assistant and its tools |

Handover uses Jira REST APIs to find ownership and work, gather suggestion evidence and change supported leads, owners and assignees. Confluence search finds owned content. Its REST API supplies page history, page owner changes and the handover page. Jira Service Management APIs supply requests, pending approvals and the internal comment linking a handover page. Jira and Confluence are both needed for the full flow. The request panel is optional for a site without Service Management.

Handover consumes Teamwork Graph through Forge's `requestTeamworkGraph`. The queries are `atlassianUserInTeams` and `atlassianTeamMembers`. They add shared team membership to successor suggestions. Comments and page edits come from REST. On the fresh rehearsal site, the graph answered but knew no teams for the caller. Suggestions continued with the other evidence.

Product calls run through `asUser()`. An admin approves and applies with their own product permissions. A preparer can only prepare the handovers they are allowed to work on. The assistant uses the same feature functions and permission checks as the screens. It has no tool for approval or apply.

Handover saves progress between short steps. Rate limits pause a step rather than discard it. Transfers recheck ownership and read back the result. The migration queue sets up the database. Transfers run from the admin's open screen. If it closes, the finished steps are saved and reopening the plan continues after them.

I kept hosting and storage on Atlassian, without Forge Remote, an external application server or calls to an outside model service. The assistant uses Rovo inside Atlassian. I have not implemented `rovo:mcp` or a Bitbucket integration.
