# app

The Handover Forge app. Read [docs/engineering.md](../docs/engineering.md) first: it explains the folders and the rules.

## Run the checks

```
npm ci
npm run check
```

## Deploy to the development environment

```
forge deploy -e development
forge install --site one-atlas-fjho.atlassian.net --product jira -e development
forge install --site one-atlas-fjho.atlassian.net --product confluence -e development
```

The app calls Confluence, so it is installed in both products on the same site. Then open Jira settings, Apps, Handover.
