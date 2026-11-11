# B0051-01 — Record the agentic aggregate command implementation contract

## Objective

Preserve the ordered research, implementation boundaries, authority rules, dependencies,
evidence tiers, and small focused commit plan for B0051 before production command edits.

## Required contract

- The requested capabilities are researched and implemented in this order: aggregate
  validation; aggregate planning; repository bootstrap; draft feature creation; planning
  review; separate feature finalization; feature context; feature readiness; plan explanation
  and reference resolution; and batch creation only after single-feature proof.
- Every durable aggregate mutation is a trusted closed-input compiler over one declarative
  mutation plan; arbitrary agent-supplied mutation plans are not accepted.
- Review remains an observation, readiness remains a projection, and finalization remains a
  separate human/policy-controlled CAS successor operation.
- No module-private DDL, new synthetic aggregate/session/context/readiness records, secrets,
  transcripts, or execution/evidence authority is introduced.
- PostgreSQL persistence and fresh CLI evidence are not claimed without explicit disposable
  credentials.

## Affected artifacts

- `/home/michael/src/personal/vector/.docs/bugfixes/B0051/README.md`;
- `/home/michael/src/personal/vector/.docs/bugfixes/B0051/steps/`;
- `/home/michael/src/personal/vector/.docs/current-task/{todo,notes,review}.md`.

## Validation

- inspect all B0051 step links and the commit ledger;
- verify no production implementation files are changed by C1;
- inspect ordered research notes and architecture findings;
- run `git diff --check` and review the scoped diff/status.

## Planned commit

`B0051-C1: Record agentic aggregate command implementation contract`

## Evidence

Committed as `e5ac2f3`; the post-C1 evidence transition was recorded in `9e2c88b`. The B0051 README, twelve numbered steps, and current-task dossier
were created/updated in a documentation-only scoped commit. The pre-commit link/title/
commit-mapping check, production-change guard, staged `git diff --check`, and scoped diff
review passed. No command implementation files changed.