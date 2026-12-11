# Scopes

Every scope in `app/manifest.yml`, and the call that needs it. Each scope is a line on the consent screen an admin must accept, and adding one later makes every admin approve the app again. A test (`app/test/manifest.test.ts`) fails when this table and the manifest disagree.

| Scope | Needed for | Call |
|---|---|---|
| `read:jira-work` | The access check: is the caller a Jira admin. The sample: the software project, its work item types, finding a half-made sample object again | `GET /rest/api/3/mypermissions`, `GET /rest/api/3/project/search`, `GET /rest/api/3/issue/createmeta/{project}/issuetypes`, `GET /rest/api/3/search/jql`, `GET /rest/api/3/filter/search`, `GET /rest/api/3/dashboard/search`, `GET /rest/api/3/project/{key}/components` |
| `write:jira-work` | The sample: creating and removing its work items, filter and dashboard, and removing its request | `POST` and `DELETE /rest/api/3/issue`, `/rest/api/3/filter`, `/rest/api/3/dashboard` |
| `manage:jira-project` | The sample: creating and removing its component | `POST /rest/api/3/component`, `DELETE /rest/api/3/component/{id}` |
| `read:jira-user` | Readiness: other active people. The sample: the caller's name for the request | `GET /rest/api/3/users/search`, `GET /rest/api/3/myself` |
| `read:servicedesk-request` | Readiness: service projects. The sample: a request type that needs only a summary | `GET /rest/servicedeskapi/servicedesk`, `GET .../servicedesk/{id}/requesttype`, `GET .../requesttype/{id}/field` |
| `write:servicedesk-request` | The sample: raising its offboarding request | `POST /rest/servicedeskapi/request` |
| `read:space:confluence` | Readiness: Confluence connected. Get started: the space picker | `GET /wiki/api/v2/spaces` |
| `read:page:confluence` | The sample: finding its pages again by title | `GET /wiki/api/v2/pages` |
| `write:page:confluence` | The sample: creating its two pages | `POST /wiki/api/v2/pages` |
| `read:graph:user:atlassian` | Readiness: Teamwork Graph answers, starting from the user | `atlassianUserInTeams` |
| `read:graph:team:atlassian` | Readiness: Teamwork Graph answers, reading teams | `atlassianUserInTeams` |

Forge SQL and the migrations queue need no scope.

Not asked for, on purpose: `delete:page:confluence` (Remove sample data leaves the two sample pages for the admin to delete) and `write:board-scope:jira-software` (there is no sample board). Both are in backend v3's list of dropped scopes.
