# 0005 The sample footprint is recorded before it is made

Status: accepted, 2026-12-11. Its last Remove sentence, that a refusal for any other reason stops Remove, is replaced by [ADR 0015](0015-remove-sample-after-a-handover.md). Finding an interrupted object by its name is replaced by [ADR 0020](0020-sample-objects-carry-a-reference.md).

## Context

Get started makes a small sample owned by the admin (plan section 20.1, as amended by backend v3: no sample board, and Remove does not delete pages). Remove must delete exactly what the sample made and nothing else, even if a call crashes between the product making an object and Handover writing down its id.

## Decision

- Twelve objects in a fixed order (`features/sample/sample-objects.ts`): the component, six work items, the filter, the dashboard, two pages and the offboarding request. Each has a fixed `seq`.
- Before each object is made, its `sample_record` row is written as `creating`. After the product answers, the row gets the product's id and becomes `created`.
- A row still `creating` on the next slice is looked up by its exact name, owned or reported by the admin, among objects no other row holds. If found it is adopted, otherwise it is made. Remove looks it up the same way.
- The first slice plans: the first software project the admin can create in (and its Task type, or its first standard type), the page space setting, and a request type from the first 10 service projects. That type is one the admin can raise, shown on the portal, not restricted, and needing only a summary, preferring one named for offboarding. What is missing is skipped with its reason, and the rest is made.
- The request is the one optional part. A service project can turn it down for reasons the API does not show beforehand, such as a form on the request type. A refusal (400, 409, 422 or 403) closes its row as `not_made` and skips it with the reason `REQUEST_REFUSED`. Any other object that is refused stops the sample, so Try again can carry on.
- Remove goes newest first. Pages are marked `kept` and stay. An object the product answers 404 for is marked `not_visible`, because 404 also means "cannot see".
- An object Remove may not delete (403) keeps its `created` row, and Remove carries on with the rest. Get started names what is left, and the permission or the search that removes it by hand. Each press of Remove sample tries refused objects once again, so it finishes once the admin has the permission. A refusal for any other reason stops Remove, as before (replaced: see [ADR 0015](0015-remove-sample-after-a-handover.md)).
- What Remove kept and found gone is counted from `sample_record`, by the rows it closed since it began. It is not counted in the saved place, which a failed slice does not save.
- A kept sample page is reused by the next sample, because Confluence refuses a second page with the same title in one space.

## Consequences

Remove never deletes by label or name alone, only by recorded id, so look-alikes the admin made by hand are never touched. The only lookups by name happen for a row a crash left `creating`. The two sample pages need the admin to delete them, which Get started says. A Jira admin is not always allowed to delete work items, because Delete work items is a project permission. Without it, the sample's six work items stay until a project admin grants it or deletes them.
