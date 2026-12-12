# Release notes

Production deployments of Handover, newest first. Each is what a judge installs from the link in [testing-instructions.md](devpost/testing-instructions.md). Development deployments are in [demo/dev-site.md](demo/dev-site.md).

## Production major version 2: Gate B (2026-12-12)

- Deployed: 2026-12-12 at 03:55 UTC with `forge deploy -e production` (Forge CLI 16.1.0), from main at `651e5b8`.
- Version: major version 2. Version 1 is the empty version Forge made when the app was registered.
- Contains: Get started with readiness, the page space and the sample (C0, C1); the scan, suggestions, review, approval and apply (C2 to C4); the handover page and handover end states (C5); the JSM request panel (C6); preparers and approvers (decision 7).
- Scopes: the 12 in [scopes.md](scopes.md), now frozen ([ADR 0013](adr/0013-production-and-sharing.md)).
- Checks before deploying: `npm run check` (typecheck, lint, 2605 tests, coverage 99.7% of statements) and `npm run test:db` (80 tests on TiDB 8.5.1) passed, and `test/manifest.test.ts` confirmed the manifest's scopes equal scopes.md.
- Distribution: Sharing with anyone, onto Jira and Confluence, with the [privacy policy](privacy.md), published at https://gist.github.com/SUMMERxKx/7e16d59488bfe5d0be83e82de4969946. Installation link: added once sharing is turned on.
