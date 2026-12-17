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

### Known issues
- The documented E2E release subset is 76/85; remaining cases and required follow-up are tracked in [the release-subset record](docs/operations/e2e-release-subset.md) (`026853a`). This is not a release declaration.
