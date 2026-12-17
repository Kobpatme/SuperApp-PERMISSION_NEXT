# CI Hardening Evidence — 2026-12-17

## Summary of Changes

This document records the changes made to resolve the DinD TLS certificate issue, add missing quality gates, and update runner documentation for IT handoff.

## Files Modified

- `.gitlab-ci.yml` — DinD client vars fixed to non-TLS, quality gates added, deploy_todo_it comment updated
- `docs/operations/ci-runner-requirements.md` — Updated status, IT actions, retry instructions, security notes
- `docs/evidence/ci-hardening-20261217/summary.md` — This file

## Git Diff (name-only)

```
.gitlab-ci.yml
docs/operations/ci-runner-requirements.md
```

## Commands Executed and Exit Codes

### Quality Gates Verification (all exit 0)

| Command | Exit Code | Output Summary |
|---------|-----------|----------------|
| `npm run check:css` | 0 | 561 files checked; 0 CSS quality violations |
| `npm run check:imports` | 0 | import closure OK: 788 files checked |
| `npm run test:predeploy` | 0 | 3 tests passed (valid catalog, unsafe role, wrong policy) |
| `npm audit --omit=dev --audit-level=high` | 0 | 1 moderate vulnerability (semver ReDoS) — does not fail at high level |

### Full Verify Suite

| Command | Exit Code | Notes |
|---------|-----------|-------|
| `npm run verify` | 0 | lint (2 warnings), typecheck, vitest (251 files, 7670 tests), db privilege inventory (5 tests), check:css, check:imports, import closure tests (6 tests) — all pass |

### YAML Validation

| Command | Exit Code | Notes |
|---------|-----------|-------|
| `node validate-yaml.js` | 0 | `.gitlab-ci.yml` parses successfully |

## Key Changes in `.gitlab-ci.yml`

### 1. DinD Client Variables (lines 4–11)

**Before:**
```yaml
DOCKER_HOST: tcp://docker:2376
DOCKER_TLS_CERTDIR: /certs
DOCKER_TLS_VERIFY: "1"
DOCKER_CERT_PATH: /certs/client
```

**After:**
```yaml
# Non-TLS DinD within job network — avoids /certs/client mount requirement.
# Runner MUST use privileged DinD service (docker:28-dind) on shared job network.
# If runner cannot run privileged DinD, IT must use Kaniko/Buildah alternative (see ci-runner-requirements.md).
DOCKER_HOST: tcp://docker:2375
DOCKER_TLS_CERTDIR: ""
# DOCKER_TLS_VERIFY and DOCKER_CERT_PATH intentionally unset for non-TLS DinD.
```

### 2. Quality Job Gates Added (lines 28–31)

Added to `quality` script:
- `npm run check:css`
- `npm run check:imports`
- `npm run test:predeploy`
- `npm audit --omit=dev --audit-level=high`

### 3. `.docker_job` Comment Updated (lines 54–58)

Updated to reflect non-TLS DinD requirement and privileged runner requirement.

### 4. `deploy_todo_it` Comment Added (line 122)

Added reference to deployment runbook:
```yaml
- echo "See docs/operations/deploy-runbook.md for the deployment runbook (to be created by IT)."
```

## Limitations / Unverified Items

**The following have NOT been validated on a real GitLab runner (this machine has no Docker daemon, only CLI):**

1. Non-TLS DinD connectivity (`docker info`, `docker build`, `docker push`) within GitLab CI job network
2. Privileged `docker:28-dind` service startup and shared job network behavior
3. Artifact transfer (`images.tar.gz` upload/download between `container_build` → `registry_push`)
4. Registry authentication and push to `$CI_REGISTRY`
5. End-to-end `build` → `push` stage execution
6. `deploy_todo_it` manual trigger (remains placeholder with `exit 1`)

**IT must validate the above after configuring the runner.** This repo only provides the client-side CI configuration.

## Security Notes (Non-TLS DinD)

- Traffic between job container ↔ DinD service is unencrypted (plain HTTP on port 2375)
- Suitable only for trusted, isolated runner networks
- Internal registry must be accessible without additional TLS termination
- MITM risk exists if job network is not isolated per-job
- Safer alternative: Kaniko/Buildah rootless on runners that support it (no privileged, no TLS cert mount needed)

## Next Steps for IT

1. Configure GitLab Runner with **privileged DinD** on shared job network (docker executor, privileged=true)
2. Or evaluate **Kaniko/Buildah** as rootless alternative if privileged DinD is not acceptable
3. Run pipeline on branch `codex/system-improvements-round-1` and retry `build` stage
4. Verify `container_build` → `registry_push` completes and images appear in registry
5. Create `docs/operations/deploy-runbook.md` for actual deployment procedure
6. Only after runner validation: consider enabling `deploy_todo_it` as real deployment job