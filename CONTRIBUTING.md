# Contributing

## Branches and commits

Create a focused working branch for each change; use a descriptive scope and avoid committing unrelated work. Commit messages follow the repository's Conventional Commit history, for example `fix(work): ...`, `feat(guarantees): ...`, `test(e2e): ...`, or `docs(handover): ...`. Use imperative, concise English descriptions and keep commits reviewable.

## Required verification gate

Before requesting review, run `npm run verify` from the repository root and ensure it exits successfully. This is the agent ship gate defined in [AGENTS.md](AGENTS.md): lint, type-check, unit-safe tests, CSS quality and import-closure checks. Report commands actually run and their outcomes. Run DB-backed or browser tests only in their explicitly provisioned gates; do not imply they were covered by `verify`.

Never weaken, remove, skip, or rewrite a test merely to make a change pass. Preserve authorization, negative-path, boundary, and regression assertions. If a test is invalid, document the defect and replace it with an equal or stronger behavior-focused check in the same change.

## Database and migrations

Any change that touches a database, schema, migration, migration application, or persistent data requires explicit approval from the responsible owner before proceeding. Do not apply migrations to a shared or production database as part of routine development. Include migration ordering, backup/rollback considerations, and required isolated verification in the review request. Follow the repository's operational runbooks.

## Accessibility and design tokens

Use existing shared design tokens and components rather than hard-coded one-off colors or spacing. Keep keyboard operation and visible focus, semantic labels, sufficient contrast, and status communication that does not rely on color alone. Target WCAG 2.2 AA and verify responsive behavior for affected workflows. Follow the operational, dense, predictable workspace direction in `AGENTS.md`; avoid decorative effects that impede scanning or throughput.

## Review and QA

Submit a focused change with its user/business intent, scope, notable risks, verification commands and results, and any limitations. Request independent code review and the relevant QA coverage; do not treat implementation or a passing unit gate as QA approval. Reviewers should assess the diff and evidence, and QA should verify observable acceptance criteria, including relevant error and permission paths. Do not claim release readiness without the required owner/IT gates. Follow the team's review/QA contract and the repository-specific rules in [AGENTS.md](AGENTS.md).
