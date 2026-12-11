# Scopes

Every scope in `app/manifest.yml`, and the call that needs it. Each scope is a line on the consent screen an admin must accept, and adding one later makes every admin approve the app again. A test (`app/test/manifest.test.ts`) fails when this table and the manifest disagree.

| Scope | Needed for | Call |
|---|---|---|
| `read:jira-work` | The access check: is the caller a Jira admin | `GET /rest/api/3/mypermissions` |
| `read:jira-user` | Readiness: other active people | `GET /rest/api/3/users/search` |
| `read:servicedesk-request` | Readiness: service projects | `GET /rest/servicedeskapi/servicedesk` |
| `read:space:confluence` | Readiness: Confluence connected | `GET /wiki/api/v2/spaces` |
| `read:graph:user:atlassian` | Readiness: Teamwork Graph answers, starting from the user | `atlassianUserInTeams` |
| `read:graph:team:atlassian` | Readiness: Teamwork Graph answers, reading teams | `atlassianUserInTeams` |

Forge SQL and the migrations queue need no scope.
