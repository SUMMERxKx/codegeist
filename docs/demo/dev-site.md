# Development site

Handover's development install, and what was observed on it. Facts here come from the Forge CLI and the app's own logs. Nothing is copied from the site by hand.

## Install

| | |
|---|---|
| App | Handover, `ari:cloud:ecosystem::app/2668b3ed-7b2c-48f9-8da0-f56cb001535b` |
| Environment | development, app version 2 |
| Site | `one-atlas-fjho.atlassian.net` |
| Installed in | Jira (installation `89c89ee1-d03d-4156-808a-01bf4c996547`) and Confluence (installation `40f79fd1-c994-490f-a496-b9e52d4b609c`) |
| Installed on | 2026-12-11 |

The Confluence install is what makes the "Confluence connected" row pass. Without it, Forge refuses Confluence calls made from the Jira install.

## Database

On install, the lifecycle trigger queued the migrations and the consumer applied all seven, as `forge logs` shows:

```
migrations ran [
  'v001_create_handover',
  'v002_create_item',
  'v003_create_suggestion',
  'v004_create_action_log',
  'v005_create_step_state',
  'v006_create_sample_record',
  'v007_create_key_value'
]
```

## Seeing the readiness check

Open **Jira settings → Apps → Handover → Get started** as a Jira admin. Each time the screen loads, the backend writes one line to `forge logs -e development`. It gives each row's state, reason and count, and never a name. For example:

```
{"route":"getReadiness","outcome":"ok","confluence":"ready CONNECTED 0","otherUsers":"ready FOUND 2", ...}
```

## C1: the sample and the page space

On 2026-12-11, C1 was deployed to development as version 3.0.0. Its new scopes made this a major version, and `forge install --upgrade` was run for Jira and for Confluence on this site to accept them. Both completed.

Each press of Create sample or Remove sample writes one log line per slice, with the step state only, for example `{"route":"makeSample","outcome":"ok","step":"running"}`.
