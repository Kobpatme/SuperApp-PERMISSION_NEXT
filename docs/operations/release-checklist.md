# Production release checklist

- [ ] Production schema and data profile approved
- [ ] Live migration dry run and reconciliation approved
- [ ] Live authorization/RLS negative-path tests pass
- [ ] Threat model and privacy/retention review approved
- [ ] Backup created and restore drill evidence current
- [ ] Load/accessibility/browser tests meet targets
- [ ] Secrets, domains, storage provider and Microsoft 365 settings verified
- [ ] Monitoring alerts and on-call/incident ownership assigned
- [ ] Deployment and module rollback rehearsed
- [ ] Domain owners approve KPI, guarantee and pricing rules

Repository gates alone do not satisfy this checklist.

Before every deployment, run `npm run check:predeploy` against the target environment using its read-only catalog credentials. Deployment is blocked unless every ledger, role, grant, policy, trigger, audit-chain, and Duct-object check passes; the command does not modify database objects.
