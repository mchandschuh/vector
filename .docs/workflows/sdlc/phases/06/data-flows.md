# Phase 06 Automatic Execution Data Flow

## Planning, approval, and dispatch eligibility

Planning may be inference-assisted. Focused roles or humans can propose requirements,
design, decomposition, questions, and execution-package content. Each inferred artifact
is attributed with producer/profile/version, bounded input provenance, uncertainty, and
policy/review disposition. A planned commit is finalized only when it contains or
exactly references its executable package; the final handoff does not re-synthesize it.

Human approval is policy-selected, not universal. A deterministic evaluator first
checks required artifacts/clarifications/predecessors, exact snapshot/context freshness,
redaction and budget rules, allowed capabilities, and repository write-scope availability.
Those hard gates always win. A selected policy may consume attributable inference signals
under declared thresholds to choose `auto-dispatch`, `needs-human-question`,
`needs-human-approval`, `needs-more-design`, `needs-smaller-planned-commit`, or
`blocked`; inference never grants approval or bypasses a hard block.

## Automatic execution and validation loop

1. **Finalize and evaluate:** A planned commit references an exact execution package.
   The deterministic evaluator returns policy-selected dispatch eligibility.
2. **Project and queue:** Generic Workflow marks changed targets dirty, reconciles
   eligibility, and queues one deterministic entry only when `auto-dispatch` applies
   and its repository/branch write scope is available.
3. **Claim and hand off:** A runner claims in a short transaction, revalidates target
   and context identity, receives attempt/lease/claim-token capability, and obtains a
   deterministic redacted handoff of the finalized package plus attempt controls.
4. **Implement:** The runner creates the assigned isolated workspace. The implementor
   edits it using approved tools and reports progress, candidate commits, validation
   requests, and blockers to the runner host only.
5. **Candidate checkpoint:** The implementor creates candidate commit `N` on the
   attempt branch. The runner independently captures base/current OIDs, changed paths,
   pre/post snapshot, and safe artifact digests/locators.
6. **Runner validation:** The runner executes declared build/test commands against that
   exact candidate. It records start/end/exit/timeout/output-digest facts and invokes
   Phase 02 snapshot/run/result ingestion with source idempotency.
7. **Repair or complete:** If required validation fails and the policy repair budget
   remains, the runner gives the implementor bounded redacted observed feedback. The
   agent repairs and creates candidate commit `N+1`; prior candidates/results remain
   immutable history. If validation passes, the runner submits required observed receipt
   references and Workflow evaluates candidate completion.
8. **Candidate completion:** Only after the required independently captured Phase 02
   observations are durable may Workflow mark `candidate-complete`. Independent review
   and accept/revise are Phase 07 work.

## Authority and return protocol

| Participant | Input/output authority | Prohibited authority |
| --- | --- | --- |
| Planning role/human | Propose or finalize planning/execution-package artifacts under selected policy | Convert inference into approval, readiness, or evidence without policy/review |
| Workflow | Queue/lease/attempt lifecycle and attempt-scoped capabilities | Edit source, run arbitrary tools, or claim observed validation success |
| Implementor | Assigned workspace/tools; report structured observations to runner | Direct Vector/PostgreSQL access, arbitrary workflow mutation, self-review/acceptance |
| Runner host | Observe Git/tests/builds; send heartbeat/result/capture references through authenticated lease-scoped protocol | Turn agent claim into fact without capture or repeat unknown external effect |
| Phase 02 ingestion | Persist normalized runner-observed snapshot/run/result facts | Execute the process it records or infer acceptance |

The runner, not the agent, holds an attempt-scoped authenticated capability containing
attempt, lease, claim token, runner instance, expiry, and permitted result operations.
It submits heartbeats, observed checkpoint receipts, candidate-completion requests,
failure, or release. Stale claim tokens and mismatched candidate/receipt identity fail
closed. The agent can use runner-provided report/request tools but never obtains raw
PostgreSQL credentials.

## External-effect ordering and recovery

```text
finalized package + auto-dispatch eligibility
  → claim/revalidate/lease
  → deterministic final handoff
  → candidate commit N
  → runner capture + validation + Phase 02 ingestion
  → repair candidate N+1 | candidate-complete
```

No database transaction spans model execution, Git mutation, or test process. If an
external action succeeds but capture/ingestion acknowledgement is absent, the runner
records `executed-not-recorded` with attempt, lease, candidate, snapshot, adapter, and
artifact-digest identity. It retries only exact capture/ingestion reconciliation and
must not repeat the unknown side effect. Lease expiry/reclaim follows the same rule.

## Observability and feedback boundaries

The runner projects agent-claimed fields separately from runner-observed facts. Each
checkpoint records candidate sequence/OID, workspace/base/post-run snapshots, command
outcome, output digest/locator, Phase 02 receipt, repair count/budget, and terminal
attempt state. Feedback returned to the implementor contains only policy-permitted,
bounded, secret-redacted observed failure information. A passing test is an observed
result, not automatic proof or acceptance; a failing test does not alone classify the
agent/model as unhealthy.