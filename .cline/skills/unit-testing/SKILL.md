---
name: unit-testing
description: Testing standard for vdb services, commands, CLI routing, and feature audit scripts.
---

# Unit Testing and Feature Audit Standard

Use this skill whenever adding or repairing a user-visible feature.

## Required coverage layers

1. **Unit test the changed domain behavior** before or alongside implementation.
   - Services: success, invalid input, error mapping, and state preservation after rejection.
   - Commands: parsing, service invocation, returned result, and option aliases.
2. **Unit test CLI routing** for multiword/nested command families.
   - Each sibling command must dispatch to its own module.
   - Help output must identify that specific command and expose its required options/positionals.
   - Reserve global options such as `--version`; feature-specific meanings need unique names (for example `--schema-version`).
3. **Run a verbose feature audit script** for an end-to-end, operator-visible proof.

## Feature audit script pattern

Create a script at `scripts/test/{feature}_test.js` for each completed command family or significant feature.

### Audit evidence model

An audit is an evidence-producing operator report, not a thin wrapper around a unit
test command. It must make it possible to answer: **what was promised, which exact
operation tested it, what observable evidence resulted, and why does that evidence
prove (or fail to prove) each invariant?**

Define an invariant catalog before executing audit steps. Every invariant needs a
stable ID, a precise human-readable description, an explicit list of required evidence
step IDs, collected evidence, and a computed proof state. For example:

```js
const INVARIANTS = {
  WRITE_REJECTION_IS_ATOMIC: {
    description: 'An invalid write fails and leaves no candidate state persisted.',
    requiredEvidence: ['N1', 'N2'],
    evidence: [],
    proven: false,
  },
};
```

Use stable, ordered IDs for audit operations. Conventional prefixes are:

| Prefix | Purpose |
|---|---|
| `H*` | Help, discovery, or public-contract documentation proof |
| `B*` | Normal behavior, setup, or successful path |
| `N*` | Negative/rejection control |
| `C*` | Concurrent/race-condition control |
| `T*` | Teardown and post-teardown absence proof |

The prefixes are guidance, not a replacement for clear titles. Every step ID must be
stable enough to cite from an invariant, documentation, a failure report, or a future
regression test. Suffixes such as `B4a` are appropriate for closely related evidence.

Each step must record:

```js
{
  id: 'N2',
  title: 'verify rejected create left no record',
  purpose: 'State-integrity evidence for WRITE_REJECTION_IS_ATOMIC.',
  proves: ['WRITE_REJECTION_IS_ATOMIC'],
  expectedExit: 0,
  checks: [{ label: 'generated logical ID is absent', test: /* ... */ }],
}
```

At execution time, print and retain the user-facing command, actual process
invocation, expected and actual exit code, raw stdout/stderr, and individual named
`PASS`/`FAIL` assertions. A step only contributes evidence when its exit expectation
and **every** named assertion pass.

At the end, calculate `invariant.proven` only if every `requiredEvidence` step ran
and passed. Print both a step summary and an invariant proof summary, including the
contributing step IDs:

```text
PASS B4: create valid record | PASS returns exact generated logical ID
PASS N1: reject malformed record | PASS returns SCHEMA_VALIDATION_FAILED
PASS N2: read after rejection | PASS generated logical ID is absent
PROVEN WRITE_REJECTION_IS_ATOMIC [N1, N2]
```

An invariant with missing, skipped, failed, or merely related evidence is **NOT
PROVEN**. A whole-script pass must never silently imply proof of an invariant that has
no complete evidence chain.

### Required output and evidence

The script must:

- Print clear runtime context: repository, run/fixture identifiers where applicable,
  strict/report mode, audit scope, and a catalog of invariant descriptions.
- Print the user-facing command and the exact process invocation for every CLI step.
- Include raw stdout, stderr, actual/expected exit code, and individually named
  pass/fail checks for every executed step.
- Exercise `--help` for **every command in the feature family** and assert that each output identifies the correct command and documents its required input.
- Invoke the actual CLI executable or local `tsx` entry directly; do not use `npm run` when the npm preamble would contaminate JSON output.
- For `--json`, parse structured output and assert exact fields/types. Never prove behavior with substring matches from echoed command text.
- Use unrelated generated IDs so one ID cannot satisfy a check for another by substring overlap.
- Test both positive and negative controls.
- For every rejected mutation, use a named follow-up read step to prove
  non-persistence or unchanged prior state. Attach both the rejection and read-after
  rejection to the relevant invariant.
- For audit-created durable state, use generated fixture IDs/namespaces, register
  best-effort interruption cleanup, execute explicit `T*` teardown steps, and perform
  a final absence check. Teardown failure is audit failure; cleanup must not hide a
  primary evidence failure.
- Print an end-of-run step table (`PASS`/`FAIL`) and invariant table
  (`PROVEN`/`NOT PROVEN`, with required/contributing evidence IDs).
- Support `--strict` to exit non-zero on any required setup, step, assertion,
  invariant, or teardown failure. Report mode may retain failures for diagnosis but
  must never label incomplete evidence as proven.

### Live-agent audit sequence

When an audit has a live owner, add explicit checks for the operator sequence rather than
testing only the owner implementation:

1. provider-free/default mode does not load the SDK or contact a provider;
2. explicit live mode adds only that owner's manifest-declared arguments, markers, and
   environment names;
3. focused JavaScript/Python/role-owner runs produce independent receipts, with no
   cross-language or cross-owner substitution;
4. the aggregate creates a unique run ID/evidence path, validates current-run redacted
   receipts, and rejects stale/synthetic/provider-free evidence; and
5. teardown proves absence of every generated fixture and temporary evidence artifact.

Run the focused owner checks before the aggregate when live configuration is authorized.
Start a fresh disposable PostgreSQL container, run `prepare:test-db` with the explicit
`--db-host`, `--db-port`, `--db-name`, `--db-user`, `--db-password`, and SSL CLI options,
then use `npm run audit:log-all --allow-live-agents --strict` for the aggregate; do not make a
single script switch from mock to live based on an environment variable. Missing provider
configuration is a named blocked result, not a failing unit-test workaround.

### Scope truthfulness and deferred behavior

Every audit must print its positive scope and material non-goals. A static,
contract-only, mock-based, or unit-test-backed audit must explicitly say it does not
prove runtime integration it does not execute (for example: trusted source resolution,
dynamic import, persistence, command routing, or real external side effects).

Each material non-goal must be linked in the relevant phase/todo document to the task
that will implement and audit it. Do not mark a feature complete solely because a
narrow audit passes; later implementation work must add the corresponding invariant,
focused test, and operator evidence before moving that behavior into the audit's
positive scope.

### Minimal implementation sketch

```js
const results = new Map();

function runStep(step) {
  // Print ID, title, purpose, user command, actual invocation, raw outputs and exit.
  const outcome = invoke(step);
  const passed = outcome.exitCode === step.expectedExit
    && step.checks.every((check) => check.test(outcome));
  results.set(step.id, { ...outcome, passed });
  for (const invariantId of step.proves ?? []) {
    if (passed) INVARIANTS[invariantId].evidence.push(step.id);
  }
  return outcome;
}

function proveInvariant(invariant) {
  invariant.proven = invariant.requiredEvidence.every((id) => results.get(id)?.passed);
  return invariant.proven;
}

const success = [...results.values()].every((result) => result.passed)
  && Object.values(INVARIANTS).every(proveInvariant);
if (strict && !success) process.exit(1);
```

## Documentation obligations

When introducing a feature audit script:

1. Add an npm script (for example `test:schema`).
2. Reference this skill and the audit-script pattern from `.docs/core/todo.md`.
3. Add the feature-specific test command, invariant catalog, evidence mapping, and
   explicit non-goals to the relevant detailed phase document.
4. Link each non-goal to the owning completion task in the phase todo; do not leave it
   only in the audit documentation.
5. Update stale implementation statuses in those documents as part of the same change.

## Completion checklist

- [ ] Regression tests fail before the defect fix and pass afterward.
- [ ] Feature/service unit tests cover positive, negative, and state-integrity paths.
- [ ] Multiword command routing has a distinct-handler regression test.
- [ ] All affected command help surfaces are checked.
- [ ] Audit has stable named steps, a described invariant catalog, and every invariant
      declares required evidence steps.
- [ ] Audit output retains raw operation evidence and ends with step plus
      evidence-backed invariant summaries.
- [ ] Rejected mutations have named read-after-rejection proofs; audit fixtures have
      teardown and final absence proof.
- [ ] Audit scope/non-goals are explicit and deferred behavior is linked to its owning
      phase-todo completion task.
- [ ] `scripts/test/{feature}_test.js --strict` passes.
- [ ] Full unit/integration suite passes.
