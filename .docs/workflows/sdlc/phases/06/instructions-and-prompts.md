# Governed Instructions, Design Briefs, and Prompt Compilation

## Instruction packs

An `instruction-pack` is a versioned, reviewable source of reusable context. It may
contain company-wide security rules, repository conventions, architecture patterns,
test commands, style guidance, or a role template. Each rule has a stable `ruleId`,
scope selector, precedence, rationale, examples/references, required/optional status,
redaction classification, owner/approval authority, and lifecycle state. Scope
selection is deterministic over declared repository, branch class, artifact type, and
role; it may not inspect undeclared prompt text to discover a more favorable rule.

Selection is never based only on semantic similarity. A design brief may propose
candidates, but applicability becomes effective only through an explicit link or a
policy-defined deterministic selector. Conflicting required rules block compilation
until a human-authorized decision resolves precedence. A prompt recipe records the
exact selected pack/rule versions.

Rule precedence is resolved by an explicit tuple such as policy tier, scope specificity,
then stable `ruleId`; ties between incompatible required rules are a configuration
error, not a reason for arbitrary ordering. A selected rule is included with its exact
pack record ID, `ruleId`, selection reason, and required/optional disposition. A pack
that is unavailable, revoked, or has an unresolved required-rule conflict prevents a
fresh compilation rather than leaving silent context gaps.

## Design brief

Each `design-brief` belongs to one planned-commit version and contains:

- the exact requirements, decisions, tests, predecessor commits, and prior findings;
- exploration query descriptors and code/artifact references with repository snapshot
  or commit scope, including tool/adapter identity, what was searched, bounds, and
  limitations; raw query output remains external unless separately permitted;
- selected and rejected pattern candidates with trade-offs;
- intended change boundary, risks, rollback strategy, and validation commands/inputs;
- unresolved questions, assumptions, answer authority, and affected gates; and
- a context budget summary identifying deliberately omitted material.

Exploration may be performed by a role runner, but the brief distinguishes cited source
facts from an agent's inference. A fresh brief is required if its selected snapshot,
inputs, instruction selections, or governing decision becomes stale. It must also
record source watermark/query time, inclusion reasons, explicit omissions, and
redaction decisions so a later compiler can reproduce the selected bounded context.

## Planning synthesis, finalized execution package, and deterministic handoff

A `prompt-specification` is a declarative recipe, not a saved opaque prompt. Planning
roles or humans may use inference to propose the design, instructions, questions, and
execution-package content it references. Every inferred section records its producer,
profile/model/version, exact bounded inputs or input digest, uncertainty, and review or
policy disposition. Inference is planning material, never implicit authority.

Before a `planned-commit` is eligible for dispatch, its finalized execution package
contains or exactly references the accepted task statement, intended change boundary,
acceptance criteria, design/decision inputs, selected instructions, required validation
checkpoints, stop contract, and inference provenance. At minimum its specification
references:

1. an approved execution profile/template and system-instruction pack;
2. the exact planned-commit and parent work-item versions;
3. selected required and optional instruction-pack rules;
4. the current design brief, acceptance criteria, validation plan, and open-blocker
   state; and
5. deterministic inclusion/budget/redaction policy.

The final-handoff recipe is validated as a closed, versioned policy input. It declares a
canonical section order (for example: stop contract, role, hard rules, task, evidence
and design context, validation, output contract), per-section token/node budgets,
overflow behavior, and whether an omitted item blocks or is reported as optional. It
does not embed secret values or unbounded raw source/log content.

The deterministic final-handoff compiler (proposed) resolves the finalized package and
its exact references in canonical recipe order, checks policy-selected dispatch
eligibility and freshness, applies redaction before rendering, and adds attempt-specific
lease/workspace/capability/budget controls. It does not use inference or silently
re-synthesize planning intent. Inputs are selected by exact record ID; a compiler
reports a required budget exclusion as `blocked`, rather than silently truncating the
governing context:

```json
{
  "status": "compiled | blocked | stale",
  "plannedCommit": {"logicalId": "...", "recordId": "..."},
  "inputs": [{"logicalId": "...", "recordId": "...", "role": "required-rule"}],
  "omitted": [{"ref": "...", "reason": "budget"}],
  "redactions": [{"rule": "...", "reason": "policy"}],
  "renderedPromptDigest": "sha256:...",
  "policy": {"logicalId": "...", "recordId": "..."},
  "selectionWatermark": "...",
  "compiler": {"id": "...", "version": "..."}
}
```

The final-handoff compiler is a versioned deterministic capability, not an agent role
or LLM session. The rendered prompt is transient by default and may be returned only to
the authorized runner process. If retention is required, store an encrypted external artifact
locator/digest, media type, availability, expiry, and redaction class under a separate
retention policy. Vector must not persist secrets merely because they appear in source
context; a redaction incident rejects durable compilation output and returns only a
safe reason/category/remediation path. The digest proves reproducibility of a permitted
rendering, not that an LLM received, understood, or followed it.

## Context freshness and execution handoff

Compilation is blocked by deterministic hard readiness blocks, policy-selected human
question/approval escalation, and unresolved required-rule conflicts. It is stale when
any required referenced version, selected source snapshot, watermark, rule-pack
lifecycle state, or readiness input changes. The isolated implementation runner receives
the compiled handoff plus exact IDs, not a claim that work is approved or validated.
The implementor has only runner-mediated repository/tool access and reports progress,
candidate commits, validation requests, and blockers to the runner host. The runner
captures actual Git/build/test results, submits scoped workflow attempt updates, and
invokes Phase 02 ingestion; it returns bounded sanitized checkpoint feedback for a
policy-limited repair loop. Phase 02 remains responsible for durable code and validation
observations.

The package also includes an explicit **stop contract**: hard blockers, prohibited
actions, required validation commands, permitted file/repository scope, and the exact
next Vector action after an external side effect. This lets an implementation agent
return a structured `blocked` result rather than expanding scope, inventing an answer,
or treating a local test run as recorded evidence.

## B0001 profile-owned runtime configuration

Autonomous Workflow profiles own one immutable, versioned `agentSettings` object. The
initial contract contains a literal, bounded `systemPrompt` and an ordered `modelChain`
of opaque `{ provider, model }` entries. Template syntax is rejected; profile prompts
contain stable role policy only and do not embed task variables, credentials, transcripts,
or unbounded repository content. The first chain entry is selected deterministically;
fallback, escalation, and retry selection are deferred.

The runtime resolves the exact enabled profile declaration required by the leased target,
verifies profile/version/role identity, and transports the complete settings object. The
application injects an API key in memory only. The Cline adapter derives `providerId`,
`modelId`, `systemPrompt`, and API-key input only at the SDK boundary. Provider/model
selection must not come from global Cline state, `~/.cline`, or environment lookup in the
durable role path. Rendered Workflow context is transient and is composed deterministically
with the literal profile prompt before startup; only safe digest/provenance metadata is
durable.

Profile declarations, descriptor digests, manifests, context bundles, traces, failure
receipts, and safe summaries exclude API keys, raw prompts, transcripts, and sensitive
context. Cline remains an execution engine; Workflow, host observations, and Phase 02
records remain evidence authority. The direct interactive prototype is not part of this
boundary. This contract was delivered by B0001 commits `72ff304`, `897b177`, `e723e3f`,
`308921c`, `dba7e74`, and `8d54905`; B0001-07 recorded that fresh live P8-18 startup
reached the SDK boundary but returned an error before tool execution, so fake-SDK success
must not be described as real-provider proof.