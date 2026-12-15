# How Handover meets the technology requirement

Review draft. I will confirm the final shared production version before submitting. The assistant is on main and in development, but is not in the recorded production release.

I built Handover on Atlassian Forge. Its [manifest](../../app/manifest.yml) declares the runtime, modules, resources and product scopes. I use TypeScript, Forge UI Kit for the screens and Forge SQL for handovers, items, suggestions, saved progress and the action log.

| Forge module | What I use it for |
|---|---|
| `jira:adminPage` | Get started, readiness, the page space, sample data and company settings |
| `jira:globalPage` | Starting a handover, reviewing the plan and following it through approval and apply |
| `jira:globalPermission` | The Prepare handovers permission, granted to nobody at installation |
| `jira:issuePanel` | Starting or linking a handover from a Jira Service Management request and showing its status |
| `sql` | The app's database |
| `trigger`, `consumer`, `function` | Installation and upgrade migrations through a queue, plus the backend functions |
| `rovo:agent`, `action` | The Handover assistant and its tools, pending production release and the latest chat retest |

I integrate Jira through its REST APIs to find ownership and work, gather suggestion evidence and change supported leads, owners and assignees. I use Confluence search to find owned content and its REST API to read page history, change page owners and maintain the handover page. I use Jira Service Management APIs for requests, pending approvals and the internal comment linking a handover page. Jira and Confluence are both needed for the full flow. The request panel is optional for a site without Service Management.

I consume Teamwork Graph through Forge's `requestTeamworkGraph`. The queries are `atlassianUserInTeams` and `atlassianTeamMembers`. They add shared team membership to successor suggestions. I read comments and page edits through REST, not the graph. [The graph write-up](bonus-teamwork-graph.md) explains the scopes, bounded reads and fallback.

I run product calls through `asUser()`. An admin approves and applies with their own product permissions. A preparer can only prepare the handovers they are allowed to work on. The assistant uses the same feature functions and permission checks as the screens. It has no tool for approval or apply.

I save progress between short steps. Rate limits pause a step rather than discard it. Transfers recheck ownership and read back the result. The migration queue sets up the database. It does not run transfers in the background. I keep the admin's screen open during apply and can resume after reopening it.

I use Atlassian hosting and storage without Forge Remote, an external application server or calls to an outside model service. The assistant uses Rovo inside Atlassian. I have not implemented `rovo:mcp` or a Bitbucket integration.

## Review evidence, not submission text

I checked the module list against the manifest and the product behavior against [the adapters](../../app/src/platform/atlassian/product-ports-as-user.ts), [scope table](../scopes.md) and [decisions](../decisions.md). [Release notes](../release-notes.md) record the production install rehearsal. The core installation, scan, review, approval, apply and Confluence page were exercised there. Agent behavior has separate development chat evidence and open checks in [the agent draft](bonus-agents.md).
