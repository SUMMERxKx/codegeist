# Scopes

Every scope in `app/manifest.yml`, and the call that needs it. Each scope is a line on the consent screen an admin must accept, and adding one later makes every admin approve the app again. A test (`app/test/manifest.test.ts`) fails when this table and the manifest disagree.

| Scope | Needed for | Call |
|---|---|---|
| `read:jira-work` | The access check: is the caller a Jira admin. The sample: the software project, its work item types, finding a half-made sample object again. The scan: the leaver's open work items, the projects and components they lead, the releases they drive, their filters (private ones too, as a Jira admin) and dashboards, requests waiting on their approval or raised by them, and projects whose data policy blocks apps. Suggestions: who commented on a work item, who leads its project, who was assigned work there lately, and whether a candidate already owns a filter of that name | `GET /rest/api/3/mypermissions`, `GET /rest/api/3/project/search`, `GET /rest/api/3/project/{key}`, `GET /rest/api/3/issue/{id}/comment`, `GET /rest/api/3/issue/createmeta/{project}/issuetypes`, `GET /rest/api/3/search/jql`, `GET /rest/api/3/filter/search`, `GET /rest/api/3/dashboard/search`, `GET /rest/api/3/project/{key}/components`, `GET /rest/api/3/project/{key}/component`, `GET /rest/api/3/project/{key}/version`, `GET /rest/api/3/data-policy`, `GET /rest/api/3/data-policy/project` |
| `write:jira-work` | The sample: creating and removing its work items, filter and dashboard, and removing its request | `POST` and `DELETE /rest/api/3/issue`, `/rest/api/3/filter`, `/rest/api/3/dashboard` |
| `manage:jira-project` | The sample: creating and removing its component | `POST /rest/api/3/component`, `DELETE /rest/api/3/component/{id}` |
| `read:jira-user` | Readiness: other active people. The sample: the caller's name for the request. Start: finding the leaver by name or account id, deactivated people included. Suggestions: whether a candidate is an active person, and whether they can be assigned work in the item's project | `GET /rest/api/3/users/search`, `GET /rest/api/3/myself`, `GET /rest/api/3/user`, `GET /rest/api/3/user/assignable/search` |
| `read:servicedesk-request` | Readiness: service projects. The sample: a request type that needs only a summary. The scan: which service projects to search, and whether a request's approval still waits on the leaver | `GET /rest/servicedeskapi/servicedesk`, `GET .../servicedesk/{id}/requesttype`, `GET .../requesttype/{id}/field`, `GET /rest/servicedeskapi/request/{key}/approval` |
| `write:servicedesk-request` | The sample: raising its offboarding request | `POST /rest/servicedeskapi/request` |
| `read:space:confluence` | Readiness: Confluence connected. Get started: the space picker. The scan: spaces the leaver owns, and spaces whose data policy blocks apps | `GET /wiki/api/v2/spaces`, `GET /wiki/api/v2/data-policies/spaces` |
| `search:confluence` | The scan: pages, blog posts, whiteboards, databases, smart links and folders the leaver owns | `GET /wiki/rest/api/search` (CQL `owner`) |
| `read:page:confluence` | The sample: finding its pages again by title. Suggestions: who edited a page | `GET /wiki/api/v2/pages`, `GET /wiki/api/v2/pages/{id}/versions` |
| `write:page:confluence` | The sample: creating its two pages | `POST /wiki/api/v2/pages` |
| `read:graph:user:atlassian` | Readiness: Teamwork Graph answers, starting from the user. Suggestions: the leaver's teams and their members | `atlassianUserInTeams`, `atlassianTeamMembers` |
| `read:graph:team:atlassian` | Readiness: Teamwork Graph answers, reading teams. Suggestions: the leaver's teams and their members | `atlassianUserInTeams`, `atlassianTeamMembers` |

Forge SQL and the migrations queue need no scope.

Every scope above is in backend v3's agreed list of 15. `search:confluence` is new in C2; changing scopes makes the next deploy a major version that each site admin approves again. C3 adds no scope.

Not asked for, on purpose: `delete:page:confluence` (Remove sample data leaves the two sample pages for the admin to delete) and `write:board-scope:jira-software` (there is no sample board). Both are in backend v3's list of dropped scopes. The boards that use a leaver's filter are not read yet: Atlassian's Jira Software spec names only `read:board-scope.admin:jira-software` for that call, which is outside backend v3's list.

Comments, page editors and project leads for suggestions are read over REST with the scopes above. Backend v3 drops `read:graph:page:confluence`, `read:graph:issue:jira` and `read:graph:issue-comment:jira`, so Teamwork Graph is asked only about teams ([ADR 0007](adr/0007-suggestions.md)).
