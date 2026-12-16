# Handover

An Atlassian Codegeist 2026 entry. When someone leaves a company, Handover finds the work and ownership it can see across Jira, Confluence and Jira Service Management, suggests successors, hands over the supported items a Jira admin approves in one reviewed batch, and lists what still needs a person.

## Layout

- `app/` the Forge app
- `docs/devpost/` text for each Devpost submission field
- `docs/demo/` video script and demo data story
- `docs/decisions.md` decisions made along the way
- `docs/release-notes.md` what is deployed to production
- `docs/privacy.md` what Handover keeps about people, and for how long
- `docs/engineering.md` how code is written here: read this first
- `docs/dependencies.md` open npm advisories, and whether they reach the shipped app
- `docs/adr/` the reason behind each decision
- `experiments/` throwaway tests, never shipped

## Install

Installation link (production, for site admins): [install Handover](https://developer.atlassian.com/console/install/2668b3ed-7b2c-48f9-8da0-f56cb001535b?signature=AYABeKX6bm4sUWJ8CLFgC4TpqHsAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBfIqWLjBHwk%2BCPZGulhoIswAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDDnikCw65UzudePhAgIBEIA71pOePa5IhLTNJ385ti%2BdGHSaNlwoVjZtXJcus9rw3N1GnSEFqQPMsCa5ZPkx0xNZkCOiQMPa1a0qQwoAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgEsEv2S%2FjOTwKZvphzmHRSDAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMwqSlvCJH4wmM90akAgEQgDudb%2FYJFHov%2B4KpNQsjRM5Gt5Bbsj0nAlFnOkOZnwvEXo%2B8W%2B0FhMoxCkQpsEkUxQRZGR8%2B4t33dvQevQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAd%2BIcuGaFko7eTEM76rg51AAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAy0M9dOrXB3sgIBqiMCARCAOzfDpwfjgzs9AaKZX7nQ3H1Smji1ICkKM0QUTtPppoXY7ztxu6AVfPih6bj8QfjyyCpRejNfdTmM6NkDAgAAAAAMAAAQAAAAAAAAAAAAAAAAANclLst8RqzAwG6Oioojucb%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADLLxb64R9KF%2FVOF96aUM%2Fsc1pj%2FWXwBlEqICuKfPwIn3PFRc%2F2LX3T%2B58EbAWUxPqtQeJ6lbKGUTvTiU9bkz3hMGnE%3D&product=jira&product=confluence)

Install it in Jira and in Confluence, then follow [docs/devpost/testing-instructions.md](docs/devpost/testing-instructions.md). Production deployments are listed in [docs/release-notes.md](docs/release-notes.md).
