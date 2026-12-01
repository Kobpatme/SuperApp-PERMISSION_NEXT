# Development and operations documentation

Start with [current status](implementation-status.md), [open decisions](open-questions.md), [architecture](architecture/overview.md), and [release gates](operations/release-checklist.md). Read `AGENTS.md` and `CODEX-MASTER-PLAN-V2.md` before development.

## Architecture and domain contracts

- [Architecture decisions](adr/0003-current-runtime-and-rebuild.md), [data model](architecture/data-model.md), [module boundaries](architecture/module-boundaries.md), [event catalog](architecture/event-catalog.md).
- [Admin](modules/admin.md), [Work/KPI](modules/work/parity-2026-10-05.md), [Buildings](modules/buildings.md), [Guarantees](modules/guarantees.md), [Car booking specification](plans/car-booking-module-spec.md).
- [Source parity acceptance](modules/parity-gates.md), [technical debt](repository-audit/technical-debt-register.md), [migration risks](repository-audit/migration-risk-register.md). These registers describe source/target risks; verify current code before treating old entries as unresolved target defects.
- [เช่าท่อร้อยสาย](modules/duct-rental.md), [กฎธุรกิจ](metrix-integration/03-business-logic-catalog.md), [parity matrix](metrix-integration/07-parity-matrix.md), [deploy/runtime provisioning](operations/duct-rental-deployment.md), [owner decisions](metrix-integration/06-integration-risks-and-open-questions.md), [offline import](metrix-integration/10-offline-import.md), [repeatable QA](quality/duct-rental/README.md).
- [Design system](product/design-system.md), [navigation model](product/information-architecture.md), [quality checks](quality/README.md).
- [MOD 1: วิเคราะห์เส้นทาง PEA/UFM](modules/permission-out.md), [MOD 2: Site Facility & Design](modules/site-facility.md), [source parity](modules/permission-out/source-parity.md), [native-module ADR](adr/0008-permission-out-native-module.md), [verification and pending activation gates](quality/permission-out/README.md).

## Deployment and maintenance

- [KPI worker รายเดือนเวลาไทย](operations/kpi-worker.md): opt-in runtime, restricted database role, retries และ repeatable synthetic checks

- [Docker / GitLab / TencentDB handoff](../DEPLOY.md), [Docker verification status](quality/docker-deployment/README.md).
- [Deployment](operations/deployment-runbook.md), [on-premise hosting](operations/on-premise-deployment.md), [backup/restore](operations/backup-restore-runbook.md), [incident response](operations/incident-response.md).
- [Car database](operations/car-booking-database.md), [import](operations/car-booking-import.md), [OSP sync](operations/car-booking-osp.md), [cutover](operations/car-booking-cutover.md).
- [Single sessions and live refresh](operations/sync-session-health.md), [authorization bootstrap](operations/authorization-bootstrap.md), [repository policy](operations/repository-policy.md).

Completed plans and historical audit/result reports are retained locally and in Git history, not required by a new checkout. Source-parity contracts and original unresolved module specifications remain available for future development.
