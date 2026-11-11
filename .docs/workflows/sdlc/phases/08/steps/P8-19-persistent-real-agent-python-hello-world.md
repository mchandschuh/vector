# Step P8-19 — Independently prove persistent real-agent Python Hello World

## Ledger row and prerequisites

Owning row: [`../todo.md`](../todo.md) → `P8-19`. Workflow mapping: end-to-end §§13, 21–24, 27–28, 35–37,
46–47, 51–55, and 58–59.

Prerequisites: P8-01 through P8-17 are proven and P8-18 has passing named JavaScript fixture evidence. P8-19 repeats
the full durable path with an independent human Python answer and declared `main.py`/`python3` validation; it must not
reuse JavaScript candidate/package/receipt/session artifacts or treat P8-18's result as language-policy proof. P8-20
will later evaluate both fixtures as inputs to final promotion.

## Required reading

1. [`../todo.md`](../todo.md) P8-19, dependency chain, audit invariants, and stated non-goal; P8-18 final artifact and
   evidence, including any bounded/live-provider limitations that must remain visible.
2. [P8-18](./P8-18-persistent-real-agent-javascript-hello-world.md) and P8-01 through P8-17 prompts/contracts,
   particularly P8-07 language successor policy, P8-13 question language validation, P8-14 answer/package successor,
   P8-15 host observations, P8-16 recovery, and P8-17 independent review.
3. `automation/interactive_hello_world.js` / helper test and Phase 07 JavaScript fixture only for the documented
   `python` → `main.py` / `python3 main.py` contrast; neither is persistent P8 proof.
4. P8 real-agent harness/configuration, `IsolatedRunner`, `RunnerIngestionCoordinator`, Phase 02 receipts, review packet,
   audit-manifest/matrix conventions, and isolated PostgreSQL/Git teardown process.

## Objective

Run a separate strict fresh-process PostgreSQL/Git **real-agent** fixture proving that the durable Phase 08 reference
path is not JavaScript-only. It persists the same bounded ambiguous Hello World command, receives an actual restricted
clarification-author Cline question, records a human answer selecting `python`, materializes the policy-defined Python
successor/package, uses a fresh compatible implementor session to create `main.py`, and has the host run exactly
`python3 main.py` with exact `Hello World` output before Phase 02 ingestion, terminal disposition, and independent
review.

This is a controlled two-language reference proof, not expansion to a general language registry. The Python profile,
package, manifest, session, worktree, candidate OID, receipt/source key, review target, and fixture namespace must all
be newly generated and separate from P8-18. Missing Python runtime, credentials, policy support, or any live-model
failure is a truthful failed/blocked fixture; do not substitute a direct script, alter expected language, or convert
P8-18 evidence into a passing Python result.

## Required fixture and evidence contract

Create an independently registered opt-in audit (for example `audit:phase8-real-agent-python`) with a distinct script,
fixture prefix, PostgreSQL namespace/database allocation, temporary Git repository, provider/model preflight, bounded
live-session budget, safe redacted logs, and explicit cleanup. It may share generic harness utilities with P8-18 only
when test identity and durable fixtures remain isolated.

Resolve provider/model/API-key configuration through `automation/lib/sdk_loader.js`, using the same environment-first
`P8_CLINE_*`/`CLINE_*` contract as the JavaScript fixture and the existing orchestrator. Use `@cline/sdk` for the
attempt-bound sessions; the Cline CLI remains an optional operator smoke-test tool and cannot replace the durable
Workflow/receipt/review correlations required here.

Use stable operation IDs and assert all of the following:

- **H:** preflight explicitly verifies `python3` availability/version, P8-07 policy's supported `python` selection and
  `main.py` / `python3 main.py` package contract, provider/model configuration, pinned-tool policy, isolated storage,
  and no credential/transcript logging.
- **B:** persist and register/reconcile the exact command; run real bounded clarification author through P8-11/P8-12;
  prove one P8-13 question, intended-human inbox visibility, exact wait linkage, and no active lease during human wait.
- **B:** record intended-human `python` answer and prove normalized answer/successor/package/target carries Python—not
  JavaScript—language policy; reconcile/requeue and start a fresh compatible implementor session with a new manifest.
- **B:** prove host-isolated candidate contains expected `main.py`; execute declared `python3 main.py`; assert exact
  trimmed `Hello World`, then capture snapshot/run/result/candidate receipts, P8-16 disposition, and P8-17 independent
  review/approval policy with exact correlations.
- **N/C:** prove wrong-human/agent answer, unsupported language fallback, JavaScript package substitution, unlisted/stale
  tool/session/lease, agent evidence claim, retained waiting lease, implementor self-review, and cross-fixture/reference
  reuse all fail without durable advancement. Every rejection includes read-after-rejection state assertions.
- **T:** dispose Cline sessions, remove Python worktree/repository/telemetry, delete namespace/test database as applicable,
  and prove no active queue/lease/attempt/session or fixture-path residue.

## Numbered delivery steps

1. **Design independent Python fixture.** Fork or parameterize the P8-18 harness only after documenting fixture
   independence: unique generated IDs, record/source keys, Git root, database namespace, session correlations, audit ID,
   expected package, and Python runtime preflight. Freeze exact output/argv and classify missing runtime/provider as
   explicit non-passing result.
2. **Exercise language-specific durable transition.** Use actual P8 public/domain/runner seams to prove the human `python`
   answer selects the P8-07 successor/package; fresh-read records to reject alias/fallback/cross-language contamination.
   Start restricted live Cline only through P8-12 and never grant direct prototype/broad tools.
3. **Capture host-observed Python behavior.** Use `IsolatedRunner` host policy to run `python3 main.py` in the candidate
   workspace, independently assert exact output and generated `main.py`, ingest Phase 02 facts through P8-15, and verify
   token-fenced candidate/terminal/review chain. Do not accept agent text or process exit alone as proof.
4. **Test isolation and negatives.** Add offline helper tests for configuration/normalization/argv/fixture identity plus
   named strict-fixture negative operations. Prove P8-18 records cannot be reused as P8-19 input/evidence and rejected
   language/authority/session cases produce no successor/queue/lease/candidate/review mutation.
5. **Register and run strict evidence.** Register dedicated audit-manifest and P8 matrix row mapping, explicitly marked
   live-provider/opt-in. Execute the strict fixture in a clean process against isolated PostgreSQL/Git resources; retain
   only redacted safe result/correlation summary, inspect final absence, and rerun relevant P8 regression checks if the
   harness changed.
6. **Validate and commit.** Run static/helper checks, explicit strict Python real-agent fixture, affected P8 audits,
   audit-manifest/matrix checks, and `git diff --check`; record provider/model/runtime/teardown evidence and any
   limitation truthfully in dossier, then commit only P8-19 artifacts. **Proposed commit message:**
   `P8-19: Prove real-agent Python Hello World`

## Implementation notes

- The current interactive prototype normalizes `python3` to `python` and declares `main.py`/`python3`; this is useful
  fixture input only. P8-19 must prove the durable P8-07/P8-14 package policy independently, not import prototype logic
  as workflow authority.
- Share no persistent namespace, repository, candidate, receipt, worker, session, or review identity with P8-18. A
  shared helper must accept all identity/runtime details explicitly and must not default to JavaScript.
- The test proves only two declared choices. It does not establish generic code-generation reliability, a language
  marketplace, browser/network support, or platform-independent Python behavior.

## Explicit non-goals

Do not expand supported languages, weaken Python policy to accept arbitrary commands/files, use JavaScript evidence as a
substitute, implement new runtime workflow features, resume sessions, merge/push/deploy, or claim production-language
coverage from this one bounded reference application.

## Definition of done

`P8-19` is `proven` only when a separate strict fresh-process PostgreSQL/Git real-agent fixture independently proves
human-selected Python → policy-specific successor/package → fresh restricted implementation session → host-observed
`main.py` / `python3` exact `Hello World` → durable Phase 02/candidate/terminal/review correlations, all named negatives,
and final artifact absence without reusing P8-18 state.
