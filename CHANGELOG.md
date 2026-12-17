# Changelog

This changelog follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Entries below summarize repository history and remain unreleased; no release is declared here.

## [Unreleased]

### Added
- Added guarantee-import reconciliation lineage and migration 0103 (`209be38`).
- Added production-readiness planning, handover and status snapshots, and security/UAT documentation (`8aaef81`, `026853a`, `1b8d7ec`).
- Added CI quality gates and IT runner handoff documentation (`3eb8e53`).

### Changed
- Hardened authentication responses, proxy-aware rate limiting, and production audit actor handling (`bc4482d`).
- Scoped Work activity links and filters and updated the Work read model (`23559c7`).
- Improved UX menu labels, search keyboard order, and Escape handling (`6d5f09a`).
- Improved map touch targets, filter spacing, and fullscreen attribution clearance (`04d6c87`).
- Updated car-booking test-database settings and failure logging (`08a6e73`).

### Fixed
- Corrected E2E release-subset fixtures and behaviors across two rounds, including timestamp normalization, fixture grants, small-text floor, 404 metadata, isolated car fixtures, workspace search role, and session-touch guard (`64dfeb8`, `7fc8f14`).
- Closed the release E2E subset to 85/85 (building-editor permissions/timeout, login-transition dark/reduced-motion, locked-account alert, title-race waits) — independently verified by QA (`ddbe472`, `40f75a5`).

### Known issues
- E2E release subset: resolved (85/85 passed, 18 Dec 2026). Composition/fixture specs outside the subset still drift; see [the release-subset record](docs/operations/e2e-release-subset.md). No release is declared here.
