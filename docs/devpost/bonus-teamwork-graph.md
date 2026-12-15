# Bonus write-up: Best apps with Teamwork Graph integration

Review draft. I have implemented graph consumption, but I have not observed a successful team response on the development site. I will confirm the final site's response before submitting and show the fallback if the graph still does not answer.

I use Teamwork Graph to add a relationship that an item's history does not provide: whether a possible successor shares a team with the person leaving. It adds evidence to a suggestion. It does not choose or approve the transfer.

## Queries and evidence

| Query | What I ask for | What it adds |
|---|---|---|
| `atlassianUserInTeams` | The leaver's teams, using their user ARI as `userId` | Team ARIs to look up next |
| `atlassianTeamMembers` | The people in each returned team, using `teamAri` | Account IDs of possible successors who share a team with the leaver |

I send these through Forge's `asUser().requestTeamworkGraph`, with the operation names `handover_teamsOfUser` and `handover_teamMembers`. I remove the leaver and duplicate members. I request up to 25 teams and 25 members per team and keep at most 100 distinct teammates. These are bounded reads, not a complete directory crawl.

A shared teammate gets the reason “Same team as the leaver”, labelled Teamwork Graph, worth 4 points. I combine it with Jira comments, Confluence page edits, project leadership and recent assignments. Those other signals come from REST APIs. I keep up to 3 checked candidates per item. Before keeping someone, I check that they are an active person, are not the leaver and have no open handover of their own. For the relevant Jira roles, I also check that they can be assigned work in the project. Filters have a same-name ownership check.

I do not ask Teamwork Graph for comments or page contributors. I do not write data into the graph.

## Scopes

I declare `read:graph:user:atlassian` and `read:graph:team:atlassian` for the user and team reads. I use the signed-in person's access. These scopes are in the manifest and [scope table](../scopes.md). The graph scopes for pages, issues and issue comments are not requested.

## Missing data

If the graph refuses a query, is unavailable or returns an errors list in an otherwise successful response, I mark the team evidence unavailable. If it returns no teams or no other members, I record that there is no team evidence. The plan distinguishes these cases. If a later team read fails, I leave out the team signal rather than use an incomplete result.

Suggestions continue with Jira and Confluence evidence. When an item has no evidence, I can use the checked default successor derived from evidence elsewhere in the handover. If there is no usable evidence anywhere, the plan says “No strong match” and leaves the choice to a person. Missing graph data does not mean that the leaver owns nothing or that a candidate is unsuitable.

## Review evidence, not submission text

I checked the queries and read bounds in [the graph adapter](../../app/src/platform/atlassian/graph/graph-adapter.ts) and [team evidence](../../app/src/features/suggest/team-evidence.ts). The [scoring code](../../app/src/features/suggest/reasons.ts) and [suggestions decision](../adr/0007-suggestions.md) define the signal. [Development notes](../demo/dev-site.md) record the unavailable graph response. The fresh-site install rehearsal also exercised the fallback, rather than a live shared-team suggestion. I still need a successful live team response to demonstrate that branch.
