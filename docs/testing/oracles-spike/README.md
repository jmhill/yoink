# TanStack Oracles spike (proposal lifecycle)

Throwaway/spike path for `@tanstack/oracles@0.0.7` against the project proposal
lifecycle decides. Ordinary API tests stay on Vitest 3; oracles use Vitest 4
via `vitest.oracle.config.ts`.

## Run

```bash
pnpm --filter @yoink/api test:oracles
pnpm --filter @yoink/api oracle-gaps -- \
  --source src/modules/task-management/domain/decisions/decide-create-project.ts,src/modules/task-management/domain/decisions/decide-confirm-proposal.ts,src/modules/task-management/domain/decisions/decide-decline-proposal.ts,src/modules/task-management/domain/decisions/decide-restore-proposal.ts,src/modules/task-management/domain/decisions/decide-change-status.ts \
  --seed 1
```

## Artifacts

- `oracle-gaps-summary.md` — checked-in copy of one gap-check `summary.md`
- `deliberate-shrink-excerpt.txt` — counterexamples from a deliberate model bug

Comparison note (Project store): see the PR description and
`oracles-spike-comparison.md` in the Yoink→Tadori Project docs.
