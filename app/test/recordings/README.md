# Recordings

Product answers the fakes replay, one folder per product, keyed by `METHOD path` exactly as the adapter asks for it.

Before a recording is saved, names and emails are removed and account ids are replaced with made up ones. Keep only the fields an adapter reads, plus enough around them to look like the real answer.

The first set follows the answer shapes in Atlassian's REST reference for each endpoint. Replace each file with a scrubbed answer from the developer site (one-atlas-fjho.atlassian.net) when a chunk first calls that endpoint there.

The scan answers added in C2 (people by account id, project leads, components, releases, owned filters and dashboards, data policies, request approvals, Confluence search and space owners) follow the reference too. The display names in them are made up.
