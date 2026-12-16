# Handover privacy policy

The public copy, given to Atlassian as the app's privacy policy, is https://gist.github.com/SUMMERxKx/7e16d59488bfe5d0be83e82de4969946. Change both together.

Last updated: 2026-12-16

Handover is a Forge app for Jira, Confluence and Jira Service Management, made by Samar Kant Khajuria for Atlassian Codegeist 2026. This policy says what Handover keeps about people, where it is kept, for how long, and how to reach us.

## What Handover keeps

Handover keeps only what it needs to plan and record a handover. On each site where it is installed it stores:

- **Atlassian account ids**: of the person leaving, the person who prepares the handover, the admin who approves and applies it, the suggested and chosen successors, and whoever made each change.
- **The leaving person's display name**, as Jira showed it when the handover started.
- **What was found at scan time**: the title, link and id of each item the leaving person owns (work items, projects, components, filters, dashboards, pages and similar), and the reasons a successor was suggested, such as how many times they commented on an item.
- **Notes** typed by the person preparing the handover, and an optional note an admin adds when sending a plan back.
- **A change log**: each change Handover made or tried, who made it, the previous and new owner, and the result. Each entry also records whether the change came from Handover's screens or from AI through Rovo chat. For a change made through AI, it keeps the reason the person gave in the chat, so the Jira admin who approves the plan can see why each change was made before anything moves.
- **Settings and progress**: the Confluence space chosen for handover pages, whether a Jira admin allows AI to change plans, the ids of the sample objects Handover made, the account id and display name of the admin who made the sample, and how far each long job has got.

Handover does not store passwords, or the contents of pages or work items. It stores an email address only if someone types one into a note or a reason. It reads email addresses and page bodies from Atlassian only while it needs them on the screen, in a chat answer or for a change, and does not keep them.

## Where it is kept

Everything above is stored in the app's Forge SQL database, which Atlassian hosts for each installation separately. Handover has no servers of its own and sends no data outside Atlassian: it declares no egress and no remote services.

Handover also writes to your own Atlassian products when you ask it to: the Confluence handover page, and an internal comment with that page's link on a Jira Service Management request. Those live in your Confluence and Jira like any other page or comment, under your site's own permissions and retention.

When someone uses Handover through Rovo chat, Handover answers Rovo, Atlassian's AI, with names and email addresses of people, and the titles, links and notes of items that person can see in Jira or Confluence at that moment. Items they cannot see are only counted. Rovo handles the conversation under Atlassian's own terms. Handover acts as that person and never sends this anywhere else.

Handover's app logs, which Atlassian keeps for the developer, hold route and operation names, outcomes, counts, error codes and kinds, and the ids and keys of items in failed calls. They never hold names, email addresses, titles or content.

## How long it is kept

Handover keeps its records for as long as it is installed on the site, so the plan and change log of each handover stay available as a record. A handover that is finished or cancelled is closed, not deleted. Handover has no automatic expiry. Remove sample deletes only the sample objects Handover made in Jira, and marks them removed in its records.

## Deletion when Handover is uninstalled

When a site admin uninstalls Handover, Atlassian removes the app's Forge-hosted data for that installation. Atlassian keeps it for 28 days after uninstalling, at the time of writing, and then deletes it. A request to Atlassian support to recover it must be made within 21 days of uninstalling, and Atlassian decides whether it can be recovered. Installing Handover again starts with no records and does not bring the old ones back. See Atlassian's [data lifecycle for Forge-hosted storage](https://developer.atlassian.com/platform/forge/storage-reference/hosted-storage-data-lifecycle/) and [recovering an app installation](https://developer.atlassian.com/platform/forge/recover-app-installation/). Pages and comments Handover wrote in your Confluence and Jira stay until you delete them.

## Who can see it

Inside your site, Jira admins can open every handover. People with Handover's Prepare handovers permission see only handovers they prepare. Each time anyone, admin or not, opens a list of items or asks about them in a chat, Handover checks with Jira and Confluence, as that person, which items they can see now. It shows the title, link, note and suggestion reasons only of those, and counts the rest. If it cannot check, it says so and shows none. Someone who loses access to an item in Jira or Confluence therefore stops seeing it in Handover too. The handover page in Confluence is seen by whoever can open that page: it holds links and notes, not item titles. Handover's developer cannot see your data: only the app's logs described above.

## Contact

Questions or requests about this policy: samar.k.khajuria@gmail.com
