# Phase 08 Durable Agent Roles, Tool APIs, and Hello World Audit Matrix

**Status:** P8-15 through P8-19 have dedicated fresh strict PostgreSQL/Git owners. P8-18 and
P8-19 have separate opt-in live-provider evidence. P8-20 remains the final promotion gate and
does not promote Phase 08 while any blocking/required row lacks fresh evidence.

## Promotion rule

No Phase 08 row may be promoted from a unit, simulated fixture, direct automation
prototype, provider `finishReason`, or aggregate report alone. A row is promoted only
when its named executable owner passes at the declared tier after the final relevant
change, and its authority negatives and teardown/absence checks pass. Live-provider
rows are opt-in and must remain visible as blocked/unproven when not run.

## Matrix rules

| Rule ID | Owner | Query basis | Severity / timing | Result shape | Evidence / status |
| --- | --- | --- | --- | --- | --- |
| `workflow.phase8.host-observation` | `module:sdlc` + `workflow` | P8-15 host-owned IsolatedRunner capture and Phase 02 receipt chain | error / observation-ingestion | candidate/snapshot/run/result receipt chain | Implemented — owner `audit.phase8-observed-execution`; strict PostgreSQL/Git and unit evidence passed 2026-09-17 |
| `workflow.phase8.runner-disposition` | `workflow` + `module:sdlc` | P8-16 closed session disposition and token-fenced lifecycle operation | error / terminal-recovery | session journal plus attempt state | Implemented — owner `audit.phase8-runner-disposition`; strict PostgreSQL/Git evidence passed 2026-09-17 |
| `workflow.phase8.independent-review-dispatch` | `module:sdlc` + `workflow` | P8-17 exact review packet/target and independent reviewer readiness | error / review-dispatch | review record, registration, projection/queue | Implemented — owner `audit.phase8-review-dispatch`; strict PostgreSQL/Git evidence passed 2026-09-17 |
| `workflow.phase8.real-agent-javascript` | `runner` + `module:sdlc` + `workflow` | P8-18 live Cline JavaScript durable path and host observations | error / live-provider operator audit | redacted live run and teardown receipt | Implemented — owner `audit.phase8-real-agent-javascript`; 2026-09-21 fresh strict explicit-provider PostgreSQL/Git/OpenRouter audit passed the complete C2/C3/C4/C5/C6 JavaScript owner gate, including real Cline transport/tool/response, host-observed `Hello World`, durable receipts, independent review, authority negatives, and container/data teardown |
| `workflow.phase8.real-agent-python` | `runner` + `module:sdlc` + `workflow` | P8-19 independent live Cline Python durable path and host observations | error / live-provider operator audit | redacted live run and teardown receipt | Implemented — owner `audit.phase8-real-agent-python` passed 2026-09-18 fresh disposable PostgreSQL/Git/OpenRouter audit with `p819_` identities, human Python answer, restricted `main.py` write, `python3 main.py` host observation, candidate/snapshot/run/result receipts, disposition, independent-review claim, and teardown. Log: `/tmp/p819-live-owner-final-1789836934.log` |
| `workflow.phase8.final-gate` | `workflow` + `module:sdlc` + `runner` | P8-20 matrix/manifest ownership, row status, deferred scope, and live evidence | error / final promotion gate | fail-closed promotion report | Implemented — owner `audit.phase8-final-gate`; strict final gate passed H1/H2/B1/B2/B3/N1/N2/N3/T1 on 2026-09-21 with independent JavaScript/Python live evidence; Phase 08 promoted while deferred scope remains unpromoted |

## Evidence tiers and dedicated owners

| Tier | Phase 08 owners | What it proves |
| --- | --- | --- |
| unit | focused Vitest/module tests | closed DTO/service behavior, rejection and state-preservation contracts |
| CLI audit | `scripts/test/phase8_*_test.js --strict` | named operator steps, invariant evidence, negative controls, and teardown |
| fresh-process PostgreSQL/Git | P8-15/P8-16/P8-17 audits | durable generic state, real Git identity, routing/authority, and fixture absence |
| live-provider | P8-18/P8-19 `--run-live` audits | real Cline session plus host-observed language-specific output; no simulation substitution |
| documentation review | P8-20 matrix/gate and dossier | ownership, current evidence, deferred scope, and truthful promotion decision |

## Preserved deferrals

Phase 08 does not promote arbitrary queueing, remote HTTP/gRPC/MCP transport, durable
transcript continuation, parent/child agents, fleet scheduling, concurrent repository
writers, merge/push/deploy, general language support, or acceptance authority for agents.