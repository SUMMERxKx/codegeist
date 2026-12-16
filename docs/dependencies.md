# Dependency advisories

What `npm audit --omit=dev` reports for `app/`, whether it can reach what Handover ships, and what was done. Checked 2026-12-16.

## What ships

Forge bundles the backend functions and the UI Kit screens. Only modules reached by an import are in those bundles, not everything in `node_modules`. I bundled every entry the manifest names with tree shaking off, which counts more than the real bundle holds, and listed each flagged package found there.

| Bundle | Entries | Flagged packages inside |
|---|---|---|
| Backend | `entry/resolvers`, `entry/ai-actions`, `entry/jobs` | None |
| Screens | `get-started`, `handover`, `request-panel` | `@forge/bridge`, `@forge/react`, and 6 files of `@atlaskit/adf-utils/traverse` |

Those three are flagged only because of packages they depend on. The packages with the actual advisories (`prosemirror-view`, `css-what`, `glob`, `minimatch`) are in neither bundle.

## Updated

`@forge/api` 8.6.1, `@forge/bridge` 7.5.1, `@forge/events` 3.0.13, `@forge/react` 12.6.2 and `@forge/sql` 4.0.13, all patch releases. `@forge/manifest` 13.11.0 comes with them, drops `cheerio` and takes a fixed `glob`. This cleared 7 of the 15 entries: `@forge/manifest`, `cheerio`, `cheerio-select`, `css-select`, `css-what`, `glob` and `minimatch`.

## Left, with the reason

8 entries remain, all from one advisory: [GHSA-c8x8-7fp4-3x9w](https://github.com/advisories/GHSA-c8x8-7fp4-3x9w), script injection when pasting into a ProseMirror editor, in `prosemirror-view` before 1.42.3.

| Entry | Why it is listed |
|---|---|
| `prosemirror-view` | The advisory itself |
| `@atlaskit/editor-prosemirror` | Pins `prosemirror-view` 1.41.9 in its latest release, 9.1.0 |
| `@atlaskit/adf-schema`, `@atlaskit/adf-schema-generator`, `@atlaskit/adf-utils`, `@atlaskit/forge-react-types` | Depend on it |
| `@forge/bridge`, `@forge/react` | Depend on those, mostly for types |

- **It does not reach Handover.** No ProseMirror file is in either bundle, and Handover has no rich text editor to paste into.
- **There is no supported fix yet.** The latest Atlassian packages still pin the older version. npm proposes `@forge/react` 10.8.0 and `@forge/bridge` 5.8.0, which are major downgrades, so they are not taken. Forcing a newer `prosemirror-view` with an override would run Atlassian's packages on a version they do not support, and change nothing that ships.

Check again when `@atlaskit/editor-prosemirror` moves to `prosemirror-view` 1.42.3 or later.
