# Phase 09 Sequential Agent Execution Protocol

This document summarizes the execution envelope embedded in every `P9-xx` step. The individual step file is authoritative for its own scope and successor.

## Start and continuation

Point an implementation agent at `P9-01`. Each step must load `.cline/skills/process/SKILL.md`, applicable repository skills/instructions, initialize a fresh canonical `.docs/current-task/{todo,notes,review}.md` dossier, create the numbered commit plan required by process Section 8, implement/validate/commit the step, and evaluate `CONTINUE` versus `STOP_BLOCKED`/`STOP_DEFERRED`.

On `CONTINUE`, the step itself names the exact successor file. The agent proceeds without requesting permission solely to advance through this already-approved Phase 09 ledger. Human input is still required wherever the Phase 09 authority model reserves a material decision to a human.

The assigned task is to continue through the ordered Phase 09 ledger until the
terminal P9-80 step records `PHASE09_COMPLETE`. Intake, current-task dossier
creation, an implementation commit, a promotion gate, or an ordinary completed
step is not a stopping condition. Stop before P9-80 only for a genuine blocking
condition or an explicitly approved deferral, and record the owner, impact,
recovery attempts, and next action in the current-task dossier.

## Dossier retention

`.docs/current-task` is the active step workspace. The completed dossier for each step is preserved in that step's final Git commit before the successor replaces the canonical files. Do not create 70 simultaneous `.docs/current-task` trees.

## Full-audit cadence

No more than 10 completed Phase 09 steps may occur after the most recent qualifying full audit. Any legitimate qualifying `npm run audit:log-all` resets the cadence count. Planned cadence checkpoints are P9-21 and P9-64 and may be skipped only when a qualifying full audit already occurred within the preceding 10 completed steps.

For Phase 09 continuation and cadence acceptance, the two direct permitted rows `audit.phase8-real-agent-javascript` (P8-18) and `audit.phase8-real-agent-python` (P8-19) may remain `BLOCKED`. `audit.phase8-final-gate` may remain `BLOCKED` only when its inspected blocker causes are exclusively those two exact IDs. All remain reported as `BLOCKED`, do not become PASS, and do not substitute for any required Phase 09 live-agent evidence. Any other failed or blocked audit remains non-exempt and requires `STOP_BLOCKED`.

Promotion gates P9-11, P9-24, P9-35, P9-54, P9-67, P9-76, and P9-80 always require a fresh qualifying `npm run audit:log-all`; recent aggregate success never waives a gate. Live-required gates D/E/F/G additionally require `npm run audit:log-all --allow-live-agents` with distinct live audit scripts/manifest entries rather than mock/live branching inside one script.

## PostgreSQL audit procedure

Before any database-backed focused audit, start a new disposable
`vector-postgres:pg17-age-1.6.0-pgvector-0.8.2` container with a unique name, host
port, and `/tmp` data directory. Source `.env` only for container `VDB_POSTGRES_*`
startup values, wait for `pg_isready`, and run database preparation first:

```bash
npm run prepare:test-db -- \
  --db-host 127.0.0.1 --db-port "$PORT" \
  --db-name "$VDB_TEST_DATABASE" \
  --db-user "$VDB_POSTGRES_USER" \
  --db-password "$VDB_POSTGRES_PASSWORD" --no-db-ssl
```

Then pass the same explicit `--db-*` arguments to the appropriate audit script. The
canonical aggregate is `npm run audit:log-all --strict`; it owns this fixture lifecycle.
Do not use `VDB_DB_*`, `VDB_POSTGRES_*`, `.vdbrc`, or `.vdbrc.json` to select the
application connection. Install cleanup traps before startup and verify container and
data-directory absence after teardown; never record passwords.

## Live-agent operator runbook

This is the required operator procedure for every Phase 09 live-required gate. It is a
runbook for producing evidence, not authorization to contact a provider. The operator
must supply explicit approval for provider/model, network and cost budget, bounded
duration, disposable fixtures, and the gate being exercised. If approval or configuration
is absent, keep the live owner `BLOCKED` and do not fabricate a receipt.

### 1. Select and configure one bounded run

Use a fresh shell and record only the generated run ID and redacted provider/model name.
Do not echo the shell, `.env`, secret-store result, or API key. For repository SDK owners,
the supported precedence is:

1. the shared `CLINE_PROVIDER` and `CLINE_API_KEY` values required by every selected live
   owner; and
2. the checked-in model constant in that owner script. Model selection is non-secret
   owner metadata, not operator environment configuration.

Legacy P8/P9 names, `CLINE_MODEL`, provider-ID aliases, provider-specific API-key names,
and persisted Cline profiles are not live configuration. Do not pass undeclared aliases to
an owner.

The loader and `scripts/live_audit_runner.js` are authoritative. The aggregate passes
only manifest-declared live environment names to the matching owner and strips those
names from other children. `scripts/configure_cline_env.sh` may be sourced for local
secret-store setup, but it must never be executed as a child or committed with a key.

For a separate Cline CLI diagnostic, the official CLI supports `cline auth`,
`--provider`, `--model`, `--data-dir`, `--json`, and `--timeout`:
`https://docs.cline.bot/cline-cli/overview`. Use an isolated data directory and a
bounded timeout. CLI diagnostics do not produce Vector live evidence; the checked-in
SDK-backed audit owner and redacted receipt ledger do.

### 2. Preflight without provider contact

Run manifest/matrix and focused preflight checks before enabling live execution:

```bash
npm run check:audit-manifest
npm run check:audit-matrix-coverage
npm run check:phase9-step-protocol
npm run audit:phase8-real-agent-javascript -- --strict
npm run audit:phase8-real-agent-python -- --strict
npm run audit:phase9-requirement-author-mock
```

Preflight may report that live composition is not proven. It must not load a live
provider, create a live receipt, or turn missing configuration into success.

### 3. Run independent live owners first

With authorized configuration in the current shell, run each required owner separately
before the aggregate. P8 owners require explicit live and durable opt-in plus the durable
fixture marker; the P9 owner requires shared configuration and live opt-in. Use
fresh fixtures and separate namespaces; never reuse another owner's receipt. Source
`scripts/configure_cline_env.sh` or inject the approved secret through a secret manager;
do not put the key in shell history or a command example:

```bash
export P8_PHASE8_DURABLE_FIXTURE=1
export LIVE_AUDIT_RUN_ID="focused-live-$(date +%s)-$$"
export LIVE_AUDIT_EVIDENCE_FILE="/tmp/${LIVE_AUDIT_RUN_ID}-evidence.json"

npm run audit:phase8-real-agent-javascript -- --run-live --run-durable --strict
npm run audit:phase8-real-agent-python -- --run-live --run-durable --strict
npm run audit:phase9-requirement-author-live -- --allow-live-agents --strict
```

Inject the approved provider/key through the sourced secret-store helper or another
approved ephemeral mechanism before these commands; never add values to the example or
shell history. Each owner remains separately selected because its model and evidence
boundary are distinct. Confirm each owner emits only its
owner ID, current run ID, redacted provider/model identity, bounded session/fixture metadata,
authority-negative results, and verified teardown. An owner that fails, times out, lacks
configuration, or leaves state behind must be repaired and rerun before promotion.

These focused runs are bounded readiness/diagnostic runs. The promotion aggregate must
repeat every required owner with its own fresh `LIVE_AUDIT_RUN_ID` and
`LIVE_AUDIT_EVIDENCE_FILE`; do not reuse focused receipts as aggregate evidence. Remove
the focused evidence file after recording its safe status and confirming its absence.

### 4. Run the explicit aggregate and inspect the handoff

The canonical live aggregate is:

```bash
npm run audit:log-all --allow-live-agents --strict
```

The default command remains separate and provider-free:

```bash
npm run audit:log-all --strict
```

The wrapper owns a unique disposable database fixture, `LIVE_AUDIT_RUN_ID`, and a
current-run evidence path. A child cannot mutate the aggregate parent's environment, so
the P8 final gate consumes the redacted receipt ledger instead. Successful promotion
requires `failed: 0`, `blocked: 0`, exit `0`, independent receipts for every required
live owner, and current-run gate validation. Configuration-only output, provider-free
execution, stale IDs, synthetic receipts, or any blocked owner is not success.

### 5. Verify teardown and transition

Inspect the aggregate log for the run ID and verify absence of the container, database
data directory, namespace/Git worktree, telemetry, and evidence file. Cleanup failure
invalidates the run even if model assertions passed. Re-run from a fresh run ID after any
correction.

P9-54 remains `STOP_BLOCKED` until the fresh provider-free aggregate, explicit live
aggregate, independent P8 receipts, P9 requirement-author receipt, and gate review all
qualify. Open P9-55 only after P9-54 records promotion from that fresh evidence. The same
runbook applies to P9-67, P9-76, and P9-80 with their own manifest-declared live owners;
never copy credentials, receipts, namespaces, or provider assumptions into a later gate.

## Stop conditions

Stop when required evidence is missing/failing, prerequisites are stale or unauthorized, repository state cannot be changed safely, a material decision belongs to human authority, or the fix would broaden the active step. Record the blocker and owner in the current-task dossier and long-lived Phase 09 status; never skip a blocked step by moving to its successor.
