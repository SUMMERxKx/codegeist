# 0007 Suggestions rank people by evidence and say where it came from, and Teamwork Graph only adds to it

Status: accepted, 2026-12-11

## Context

C3 suggests a successor for each item the scan found (backend v3, chunk C3). The admin must see why someone is suggested before trusting it. Teamwork Graph is in preview. On the development site it answers "permission checks temporarily unavailable", and on other sites it may refuse or know no team. Backend v3 drops `read:graph:page:confluence`, `read:graph:issue:jira` and `read:graph:issue-comment:jira`, so the graph cannot be the source of comments or page edits.

## Decision

- Each reason is a chip with its source. Evidence and points, from the plan:

  | Reason | Source | Points | Call |
  |---|---|---|---|
  | Commented on the work item | Jira | 3 a comment, 9 at most | `GET /rest/api/3/issue/{id}/comment` |
  | Edited the page | Confluence | 3 a version, 9 at most | `GET /wiki/api/v2/pages/{id}/versions` |
  | Same team as the leaver | Teamwork Graph | 4 | `atlassianUserInTeams`, then `atlassianTeamMembers` |
  | Leads the item's project | Jira | 3 | `GET /rest/api/3/project/{key}` |
  | Among the three people most assigned work in that project in the last 90 days | Jira | 2 | `GET /rest/api/3/search/jql` |
  | Default successor | Handover | 0 | None |

  Comments and page edits come over REST with scopes already held, in place of the dropped graph scopes. Teamwork Graph is used only for team membership.
- Candidates are ranked by score, then by number of reasons, then by account id, so a rerun ranks the same way. Each item keeps up to three in `suggestion`, rank 1 being the suggestion and ranks 2 and 3 the alternatives.
- Before a candidate is kept, it must pass the successor checks:
  - It is not the leaver.
  - Jira knows the person.
  - The person is an active Atlassian account, not an app or customer.
  - The person has no open handover of their own.
  - For work items and project, component and release roles, they can be assigned work in the project.
  - For filters, they do not already own a filter of the same name, which Jira would refuse.

  Only the 12 strongest candidates for an item are checked, which bounds the calls.
- When an item has no evidence, it suggests the default successor. That is the person with the most points across the handover's suggestions who passes the checks for that item. When nobody has any evidence, the item shows "No strong match" and suggests nobody. Checklist items (approvals, requests, blocked projects and spaces) take no successor.
- Teamwork Graph failing (any error Atlassian answers, 200 with errors included) or knowing no team is normal. Suggesting goes on without the team signal, and the plan says which it was. Teams are read one team at a time, up to 25 teams of 25 people, 100 teammates in all.
- Suggesting is one step (`phase = suggest`) run by the step runner ([ADR 0004](0004-long-jobs-in-short-slices.md)). It runs in three stages: teams, then evidence item by item, product by product, then the default for items left without one. The cursor keeps the team found and the place reached. Each item's suggestions are replaced as a whole, so a slice repeated after a crash adds nothing twice.
- The plan screen starts suggesting by itself once the scan has finished. **Scan again** sets a prepared handover back to scanning and clears both steps' cursors, so a rescan picks up new comments and edits. It does nothing while either step is running elsewhere.

## Not in C3

- Editing a successor, preview and apply come in C4.
- Items not found again by a rescan stay in the plan until C4's sweep removes them.
- The JSM agent check is not applied, because JSM items take no successor.
- The Teamwork Graph node shapes (`AtlassianTeam.id`, `AtlassianUser.accountId`) follow Atlassian's documentation. They have not been seen answering on the development site, which has not answered any graph query yet.

## Consequences

Every suggestion can be explained by its chips, and a site without Teamwork Graph still gets suggestions from Jira and Confluence. A suggestion is a hint the admin confirms in C4, not a decision.
