# 0020 Sample objects carry a reference, and only that proves Handover made one

Status: accepted, 2026-12-16. Amends [ADR 0005](0005-sample-footprint.md).

## Context

When a call stopped between asking for a sample object and recording its id, the next one looked for an object with the same name and took it. If the create had failed, and the admin already had a filter of that name, Handover adopted the admin's filter and Remove sample deleted it.

## Decision

- Each attempt has a random marker, stored in `sample_record.marker` before the object is made. The object carries it as `handover-sample-<marker>`, in a field its product already has:

  | Object | Where the reference is |
  |---|---|
  | Component, filter, dashboard | The description |
  | Work item | A second label |
  | Page | The body |
  | Request | The end of the summary, the only field the request type is known to accept |

- Only an object carrying the record's own reference is taken for the one an interrupted attempt made. A name match is never enough, in Create or in Remove.
- If none is found, the record becomes `unresolved`. Create makes the object afresh with a new record, and Remove carries on. Get started says what could not be confirmed, and that nothing was taken over or deleted. Each press of Remove sample looks again, and deletes what it then finds.
- An answer that means nothing was made closes the record as `not_made`.
- When someone else's component, filter, dashboard or page already has the name, the sample's own is made with the reference after its name. A sample page kept from an earlier sample is used again, known by its recorded id.
- A sample made before this change has no markers. Remove still deletes it by its recorded ids. A record of that age with no id becomes `unresolved`, because nothing can prove what it made.

## Consequences

Handover can leave a sample object behind, and says so, but it never takes or deletes one it cannot prove it made. A record for a create that truly failed, with no answer to say so, stays listed as unresolved. The reference is visible in the product on each sample object. No scope is added.
