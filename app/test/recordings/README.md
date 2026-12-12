# Recordings

Product answers the fakes replay, one folder per product, keyed by `METHOD path` exactly as the adapter asks for it.

Before a recording is saved, names and emails are removed and account ids are replaced with made up ones. Keep only the fields an adapter reads, plus enough around them to look like the real answer.

The first set follows the answer shapes in Atlassian's REST reference for each endpoint. Replace each file with a scrubbed answer from the developer site (one-atlas-fjho.atlassian.net) when a chunk first calls that endpoint there.

The scan answers added in C2 (people by account id, project leads, components, releases, owned filters and dashboards, data policies, request approvals, Confluence search and space owners) follow the reference too. The display names in them are made up.

The suggestion answers added in C3 (work item comments, a project with its lead, recent assignees, assignable people, page versions, and the Teamwork Graph team members) follow the reference too. The graph answers follow the curated query documentation, because the development site has not answered a graph query yet. Teamwork Graph recordings are keyed by operation name.

The review and apply answers added in C4 (people's emails, a component and a page read live, a filter read with `overrideSharePermissions`, a dashboard, the owner and lead changes, the assignee read with `reconcileIssues`, and the bulk move and its task) follow the reference and the answers Gate A saw on the developer site. The email addresses in them are made up.

The request panel answers added in C6 (a request read by key, its internal comments, a posted internal comment, and `mypermissions` for an agent on a request) follow the reference. The comment texts and display names in them are made up.
