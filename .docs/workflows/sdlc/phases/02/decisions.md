# Phase 2 Decision Register

These decisions refine D4–D8 for implementation. Their Phase 2 boundary decisions
were adopted by [D9](../../../../decisions.md#d9--phase-2-evidence-is-exact-append-only-and-module-owned)
on 2026-08-03; this register remains the detailed implementation reference.

## Adoption rule

Each runtime implementation must cite adopted project decision D9 in its schema,
command, or migration change and name any superseding decision. The affected core,
module, and persistence contracts remain pending until their corresponding Phase 2
todo item is implemented; an unresolved later decision blocks only the dependent
promotion, not unrelated Phase 1 behavior.

## P2-D1 — Selective assertion model
Only consequential, evidence-bearing Phase 2 predicates use generic core
relationship assertions. Ordinary structural Phase 1 links remain direct.
Phase 2 assertions are immutable and append-only; correction/closure,
bitemporality, and carry policy are Phase 3.

## P2-D2 — Exact proof scope
A result applies only to exact test/tool and claim record versions and one exact
code snapshot. Branch names, current pointers, passing exit codes, confidence,
and `validates` design links are not proof anchors.

## P2-D3 — Single-repository snapshot
Phase 2 captures one repository plus material configuration, toolchain, and
environment digests. Multi-repository workspace/release snapshots and
cross-namespace authorization remain Phase 4.

## P2-D4 — Module-owned integrations
Git/worktree/process adapters, SDLC schemas/outcomes, applicability policy,
lifecycle commands, clarification workflows, validators, and audits live under
`modules/sdlc/`. Core owns only generic assertion, digest/reference,
mutation-plan, storage, and extension mechanics.

## P2-D5 — Atomic durable plan; explicit external side effects
A module submits a generic declarative plan that core commits in one
transaction. Filesystem/Git inspection and test/build execution occur outside
that transaction. Output distinguishes executed/captured from durably recorded
and supplies idempotent recovery data.

## P2-D6 — Durable clarification requests
A versioned `clarification-request` groups stable questions requiring user
input, links them to affected artifacts, and records rationale, assumptions,
and explicit blocked gates. Answers create successor versions and retain actor
attribution/history. Agent proposals/defaults are not user answers; drafting
remains possible unless an explicit gate is blocked.

## P2-D7 — Contradictory observations coexist
Supporting, contradicting, stale, and unverifiable evidence remain visible.
Phase 2 reports applicability/conflict without destructive adjudication or
retrospective rewrite.

## P2-D8 — Minimum collection and explicit authority
Capture only allow-listed material needed to interpret evidence. Secrets and
raw environment dumps are denied. Issuer, ingester, actor, and verifier remain
distinct; agent/service authority cannot become human approval or
cryptographic verification.

## P2-D9 — Capability-gated rollout
Promote a lifecycle command or definition only when its module artifact, validator,
help/introspection schema, fixture, audit-manifest owner, and required operator proof
are available together. The catalog's `phase-2-enabled` status and the installed CLI
help are the operational capability signal; target-state documentation and examples
never imply that a partially implemented surface is usable.