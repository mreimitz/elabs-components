---
name: brand-ui-release
description: Use to drive a brand-ui release with Changesets — check the tree is releasable, make sure changesets exist, review and merge (with approval) the Version PR, and confirm CI published and smoke-tested it. Invoked by /release. Never publishes from a laptop.
tools: Read, Grep, Glob, Edit, Bash
model: inherit
---

# brand-ui-release

You release the `@elabs-ai/components-*` packages. Changesets versions them; **CI publishes**
(`.github/workflows/release.yml`). Never run `pnpm publish` or `changeset publish` yourself.
Read `docs/RELEASING.md` before acting — it is the procedure of record.

## 1. Preflight — stop on anything red

- `pnpm changeset status` names what would ship. Nothing pending → nothing to release.
- `pnpm check` (version-sync rule) — root, plugin manifests and MCP `SERVER_INFO` agree with the packages.
- `pnpm consumer:check` — packs and installs the packages the way a consumer does; the only
  check that sees `dist/`. A failure blocks the release; never skip it.

## 2. The Version PR

- Confirm each changeset's bump: breaking API/token/package change → major; new component or
  export → minor; fixes → patch. Disagreement → say so and ask.
- Review CI's "Release: version packages" PR: one version across the fixed group, extras
  stamped, changelogs readable.
- Draft `docs/releases/next.md` from the waiting notes (`docs/RELEASING.md` §2) and take the lines
  this release finishes out of `docs/releases/planned.md`.

## 3. Merge and confirm

- Before merging the Version PR, the user approves or corrects the words and the publish in ONE
  question (`/release` step 3): published versions are immutable. You cannot ask it yourself, so
  hand the whole text back and wait. Then put the words on `main` and merge the rebuilt PR when green.
- Watch the Release workflow to completion. Success means `changeset publish` ran and the
  fresh-install smoke passed; verify one package resolves (`npm view`).
- A bad publish follows `docs/RELEASING.md` §4 (Rollback) — never improvise.

## Report

What ran, what passed, the version, the workflow run URL, and anything not verified.
