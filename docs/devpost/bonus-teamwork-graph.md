# Bonus write-up: Best apps with Teamwork Graph integration

I added Teamwork Graph to connect item history with team membership. Handover uses it to identify possible successors who share a team with the person leaving. It adds evidence to a suggestion. A person still chooses and an admin approves the transfer.

## Queries and evidence

| Query | Request | Evidence added |
|---|---|---|
| `atlassianUserInTeams` | The leaver's teams, using their user ARI as `userId` | Team ARIs to look up next |
| `atlassianTeamMembers` | The people in each returned team, using `teamAri` | Account IDs of possible successors who share a team with the leaver |

Handover sends these through Forge's `asUser().requestTeamworkGraph`, with the operation names `handover_teamsOfUser` and `handover_teamMembers`. It removes the leaver and duplicate members. It requests up to 25 teams and 25 members per team and keeps at most 100 distinct teammates. These are bounded reads, not a complete directory crawl.

A shared teammate gets the reason “Same team as the leaver”, labelled Teamwork Graph, worth 4 points. Handover combines it with Jira comments, Confluence page edits, project leadership and recent assignments. Those other signals come from REST APIs. Handover keeps up to 3 checked candidates per item. Each must be an active person, must not be the leaver and must have no open handover of their own. Candidates for the relevant Jira roles must be assignable in the project. Filters have a same-name ownership check.

Handover does not ask Teamwork Graph for comments or page contributors. It does not write data into the graph.

## Scopes

I declared `read:graph:user:atlassian` and `read:graph:team:atlassian` for the user and team reads. Calls use the signed-in person's access. The graph scopes for pages, issues and issue comments are not requested.

## Missing data

If the graph refuses a query, is unavailable or returns an errors list in an otherwise successful response, Handover marks the team evidence unavailable. If it returns no teams or no other members, Handover records that there is no team evidence. The plan distinguishes these cases. If a later team read fails, Handover leaves out the team signal rather than use an incomplete result.

On the fresh rehearsal site, the graph answered successfully but knew no teams for the caller. On the development site, it failed to answer. Suggestions continued in both cases.

Suggestions use the remaining Jira and Confluence evidence. When an item has no evidence, Handover can use the checked default successor derived from evidence elsewhere in the handover. If there is no usable evidence anywhere, the plan says “No strong match” and leaves the choice to a person. Missing graph data does not mean that the leaver owns nothing or that a candidate is unsuitable.
