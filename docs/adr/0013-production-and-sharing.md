# 0013 Production: shared by installation link, installed in Jira and in Confluence, scopes frozen

Status: accepted, 2026-12-12

## Context

Judges install Handover themselves, on their own sites, from a link in the Devpost testing field. Forge gives such a link only for a production deployment whose distribution is set to "Sharing with anyone" in the developer console, and only a site admin can install from it ([Distribute your apps](https://developer.atlassian.com/platform/forge/distribute-your-apps/)). "Sharing within organization" refuses installers from other organizations, so it would refuse every judge.

Handover's modules are all in Jira, and Jira Service Management runs inside Jira. It also calls Confluence, and Forge refuses those calls unless the app is installed in Confluence on the same site ([dev-site.md](../demo/dev-site.md#install)). Atlassian's page on sharing says that when Jira and Confluence are both chosen, the installer must install the app on both.

Each scope is a line an admin accepts at install. A scope added after judges install makes their next upgrade wait for a site admin to approve it again.

## Decision

- **Production is what judges get.** `forge deploy -e production` from `app/`, and the distribution is "Sharing with anyone", installable onto Jira and Confluence. The console asks for a public privacy policy and whether the app stores personal data (it does): the policy is [privacy.md](../privacy.md), published as a public gist at https://gist.github.com/SUMMERxKx/7e16d59488bfe5d0be83e82de4969946 because this repository is private. The installation link is in [testing-instructions.md](../devpost/testing-instructions.md) and the README.
- **Installed in both products from one link.** The install dialog ticks Jira and Confluence by default, and one Install installs both (seen in the Gate B rehearsal). The instructions say to keep both ticked, and to open the link again for the other product if only one was installed. Turning Handover into one installation with Confluence as a connected product would change the manifest and need the development site's Confluence install removed first, so it is not done for the hackathon.
- **Scopes are frozen** at the 12 in [scopes.md](../scopes.md), the set of production major version 2. A change that needs another scope stops for a decision instead of being deployed.
- **Production deploys are deliberate.** Each one is recorded in [release-notes.md](../release-notes.md) with its commit and version. The plan's last one is before the Devpost submission, so judges see what the video shows.

## Consequences

A judge with a site admin account installs both products in one pass and needs nothing from us. Get started's "Confluence is connected" row tells them if Confluence was left out. Production keeps no time limit, unlike development deployments. The installation link stays valid until someone presses "Generate new link" in the console, which disables it, so that button is not used once the link is on Devpost.
