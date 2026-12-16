# Release notes

Production deployments of Handover, newest first. Each is what a judge installs from the link in [testing-instructions.md](devpost/testing-instructions.md). Development deployments are in [demo/dev-site.md](demo/dev-site.md).

## DRAFT, not deployed: the assistant, the rehearsal fixes and the audit fixes

This entry is a draft. Nothing in it is in production until every **[FILL IN]** is replaced and the word DRAFT is removed.

- Deployed: **[FILL IN: date and UTC time]** with `forge deploy -e production` (Forge CLI **[FILL IN: CLI version]**), from main at **[FILL IN: commit]**.
- Version: **[FILL IN: version]**. The scopes are the same as in version 2, so I expect a minor version that reaches existing installs by itself. **[FILL IN: confirm this from the deploy output and `forge install list`]**
- Live test before the release, on the development site: **[FILL IN: development version tested, date, and the release line of Part 1 word for word]**
- Live test after the release, on the rehearsal site: **[FILL IN: date and the result of Part 2, or "not run yet"]**
- New since version 2:
  - The Handover assistant in Rovo chat, with changes by AI off until a Jira admin allows them ([ADR 0014](adr/0014-rovo-agent.md)).
  - **Include sample rows only**, dashboard names on the handover page, and readiness labels that are no longer cut off ([ADR 0016](adr/0016-rehearsal-plan-and-page-links.md)).
  - Remove sample carries on past an object Jira will not delete, and names it ([ADR 0015](adr/0015-remove-sample-after-a-handover.md)).
  - Plans with more than 50 successors show everyone, in the review and on the page ([ADR 0010](adr/0010-handover-page.md)).
- Fixed after the audit:
  - Items are shown only to people who can see them in Jira or Confluence at that moment ([ADR 0017](adr/0017-show-items-only-to-who-sees-them-now.md)).
  - No change can land on a plan after it is approved ([ADR 0018](adr/0018-one-hold-on-the-plan.md)).
  - A lost answer never makes a bulk reassignment run twice, and no move loses its log entry ([ADR 0019](adr/0019-writes-that-survive-a-lost-call.md)).
  - The sample carries a reference, and Handover never takes or deletes an object without proof that it made it. The sample request is now called "Offboarding: (name) (handover-sample-…)" ([ADR 0020](adr/0020-sample-objects-carry-a-reference.md)).
- Database: three new steps, `v008_sample_create_marker`, `v009_item_pending_log` and `v010_action_event_key`. Each adds one empty column. Forge sends no upgrade event for a minor version, so the first call on each site starts them, and until they finish the screens say the database is still being set up ([ADR 0021](adr/0021-migrations-on-the-first-call.md)). After deploying I open Handover once on each of my own sites. A sample made by version 2 can be finished, handed over and removed on this version.
- Scopes: the 12 in [scopes.md](scopes.md), unchanged.
- Checks before deploying: `npm run check`, `npm run test:db` and `npm run test:e2e` **[FILL IN: counts at the deployed commit]**, and `forge lint` **[FILL IN: result]**.

## Production major version 2: Gate B (2026-12-12)

- Deployed: 2026-12-12 at 03:55 UTC with `forge deploy -e production` (Forge CLI 16.1.0), from main at `651e5b8`.
- Version: major version 2. Version 1 is the empty version Forge made when the app was registered.
- Contains: Get started with readiness, the page space and the sample (C0, C1); the scan, suggestions, review, approval and apply (C2 to C4); the handover page and handover end states (C5); the JSM request panel (C6); preparers and approvers (decision 7).
- Scopes: the 12 in [scopes.md](scopes.md), now frozen ([ADR 0013](adr/0013-production-and-sharing.md)).
- Checks before deploying: `npm run check` (typecheck, lint, 2605 tests, coverage 99.7% of statements) and `npm run test:db` (80 tests on TiDB 8.5.1) passed, and `test/manifest.test.ts` confirmed the manifest's scopes equal scopes.md.
- Distribution: Sharing with anyone, onto Jira and Confluence, with the [privacy policy](privacy.md), published at https://gist.github.com/SUMMERxKx/7e16d59488bfe5d0be83e82de4969946. Sharing was turned on 2026-12-12 at 22:16 UTC. Installation link: [install Handover](https://developer.atlassian.com/console/install/2668b3ed-7b2c-48f9-8da0-f56cb001535b?signature=AYABeKX6bm4sUWJ8CLFgC4TpqHsAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBfIqWLjBHwk%2BCPZGulhoIswAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDDnikCw65UzudePhAgIBEIA71pOePa5IhLTNJ385ti%2BdGHSaNlwoVjZtXJcus9rw3N1GnSEFqQPMsCa5ZPkx0xNZkCOiQMPa1a0qQwoAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgEsEv2S%2FjOTwKZvphzmHRSDAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMwqSlvCJH4wmM90akAgEQgDudb%2FYJFHov%2B4KpNQsjRM5Gt5Bbsj0nAlFnOkOZnwvEXo%2B8W%2B0FhMoxCkQpsEkUxQRZGR8%2B4t33dvQevQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAd%2BIcuGaFko7eTEM76rg51AAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAy0M9dOrXB3sgIBqiMCARCAOzfDpwfjgzs9AaKZX7nQ3H1Smji1ICkKM0QUTtPppoXY7ztxu6AVfPih6bj8QfjyyCpRejNfdTmM6NkDAgAAAAAMAAAQAAAAAAAAAAAAAAAAANclLst8RqzAwG6Oioojucb%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADLLxb64R9KF%2FVOF96aUM%2Fsc1pj%2FWXwBlEqICuKfPwIn3PFRc%2F2LX3T%2B58EbAWUxPqtQeJ6lbKGUTvTiU9bkz3hMGnE%3D&product=jira&product=confluence)
- Install rehearsal: 2026-12-12, 22:17 to 22:43 UTC, on a new site in its own organization, following only the testing instructions. Installing in Jira and Confluence, readiness, Create sample, the scan, review, approval and apply (11 moved, 0 not moved) and the handover page worked. Remove sample stopped at the dashboard the handover had moved: fixed in main by [ADR 0015](adr/0015-remove-sample-after-a-handover.md), not yet in production. The testing instructions were corrected from what the rehearsal saw.
