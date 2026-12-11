# 0005 The sample footprint is recorded before it is made

Status: accepted, 2026-12-11

## Context

Get started makes a small sample owned by the admin (plan section 20.1, as amended by backend v3: no sample board, and Remove does not delete pages). Remove must delete exactly what the sample made and nothing else, even if a call crashes between the product making an object and Handover writing down its id.

## Decision

- Twelve objects in a fixed order (`features/sample/sample-objects.ts`): the component, six work items, the filter, the dashboard, two pages and the offboarding request. Each has a fixed `seq`.
- Before each object is made, its `sample_record` row is written as `creating`. After the product answers, the row gets the product's id and becomes `created`.
- A row still `creating` on the next slice is looked up by its exact name, owned or reported by the admin, among objects no other row holds. If found it is adopted, otherwise it is made. Remove looks it up the same way.
- The first slice plans: the first software project the admin can create in (and its Task type, or its first standard type), the page space setting, and the first service project with a request type that needs only a summary, preferring one named for offboarding. What is missing is skipped with its reason, and the rest is made.
- Remove goes newest first. Pages are marked `kept` and stay. An object the product answers 404 for is marked `not_visible`, because 404 also means "cannot see".
- A kept sample page is reused by the next sample, because Confluence refuses a second page with the same title in one space.

## Consequences

Remove never deletes by label or name alone, only by recorded id, so look-alikes the admin made by hand are never touched. The only lookups by name happen for a row a crash left `creating`. The two sample pages need the admin to delete them, which Get started says.
