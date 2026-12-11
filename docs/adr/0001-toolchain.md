# 0001 Toolchain

Status: accepted, 2026-12-11

## Context

Handover's practices (docs/engineering.md) need checks a new team does not have to learn. The Forge CLI bundles the app with its own copy of TypeScript (5.9 in Forge CLI 16.1) through ts-loader and the app's `tsconfig.json`, so the deployed build type checks with that version, not with the one in `package.json`.

## Decision

- TypeScript 5.9, strict, matching the Forge CLI's bundled compiler, so a local `npm run typecheck` and `forge deploy` agree.
- ESLint with typescript-eslint's strict type checked rules. Layering is the `no-restricted-imports` rule (typescript-eslint's version, which can allow type only imports) configured per folder, with no plugin for it. `eslint-plugin-sonarjs` is used for one rule only, `no-commented-code`.
- Prettier for formatting.
- Vitest for tests.
- One GitHub Actions workflow running typecheck, lint and tests on every pull request.

## Consequences

Moving to a newer TypeScript waits for the Forge CLI to bundle it. A new layer or folder rule is one line in `eslint.config.mjs`.
