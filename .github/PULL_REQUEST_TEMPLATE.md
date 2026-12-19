## Summary
<!-- Describe the performance profile, SLO threshold change, or reporting update -->

## Performance QA Checklist
- [ ] `npm run typecheck` and `npm run lint` pass with 0 errors
- [ ] `npm run build` bundles all k6 profiles cleanly
- [ ] `npm run perf:smoke` passes all SLO Quality Gates locally
- [ ] No sensitive credentials or external production targets hardcoded
- [ ] Updated `docs/performance-test-plan.md` if workload weights or SLO budgets changed
