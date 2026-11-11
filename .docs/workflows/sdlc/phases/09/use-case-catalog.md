# Phase 09 Use-Case Catalog

**Status:** implementation fixture catalog. UC-01–UC-41 originate from the planning memory dump; UC-42–UC-56 are audit-derived additions/corrections. Step prompts cite these IDs as test obligations.

Each use case should eventually specify input, expected proposal/question, ambiguity type,
human-question decision, durable artifacts, forbidden behavior, gate effect, invalidation,
and named evidence.

### A. Idea intake and product boundary

#### UC-01 — Clear low-risk idea with authorized defaults

**Input:** “Create a local CLI reading list. I can add a title, list unread items, and mark
an item as read.”

Expected: preserve the intention; propose one local user, local storage, no accounts/no
sharing/no synchronization as explicitly permitted defaults; draft requirements and criteria;
record defaults as assumptions; proceed without a question only under matching policy.

Forbidden: invent cloud, mobile, authentication, deployment, or treat “local” as a security/
privacy approval.

#### UC-02 — Intended user missing

**Input:** “Build a dashboard for tracking projects.”

Expected: classify product-boundary ambiguity; identify effects on identity, authorization,
tenancy, collaboration, privacy, and deployment; ask: “Who will use the first version: only
you, a small internal team, or external customers?” Architecture is blocked while drafting may
continue.

#### UC-03 — Desired outcome is not observable

**Input:** “Make an app to improve productivity.”

Expected: retain it only as intention; ask for the first user task and measurable result;
create no implementation work.

#### UC-04 — Explicit v1 boundary and exclusions

**Input:** “Build a meal planner for my household. V1 should create a weekly plan and grocery
list. No shopping integrations, nutrition tracking, or multiple households.”

Expected: capture positive scope and exclusions, derive bounded requirements without a
question, and prevent excluded features entering decomposition.

#### UC-05 — Scope contradiction

**Input:** “Build an offline-only app that synchronizes in real time across all family devices.”

Expected: record a contradiction rather than assume; ask whether cloud sync, local-network
sync, or no sync is intended; block architecture and planned commits.

### B. Requirements and acceptance criteria

#### UC-06 — User story to observable acceptance criteria

**Input:** “As a reader, I want to mark a book as finished so I know what I have completed.”

Expected: preserve actor/need/goal; propose criteria for state change, visible updated list,
and defined repeat-action behavior. Criteria require policy/human finalization before planning.

#### UC-07 — Vague non-functional requirement

**Input:** “The app should be fast.”

Expected: classify non-functional ambiguity; ask for operation, load, environment, and
latency/throughput limit; do not invent a target.

#### UC-08 — New requirement conflicts with an exclusion

**Input:** A current boundary says “no accounts”; a later idea says “allow users to sign in from
any device.”

Expected: create a scope-change proposal, ask whether v1 boundary changes, and invalidate
affected identity/storage/hosting/privacy artifacts if accepted.

#### UC-09 — Requirement lacks acceptance conditions

**Input:** “The system must support exporting reports.”

Expected: create only incomplete draft; request formats, content, actor/authorization,
frequency/size, and failure behavior; block affected finalization.

#### UC-10 — Compound epic

**Input:** “Users can register, reset passwords, manage profiles, and receive notifications.”

Expected: split into linked independently deliverable requirements; do not create one large
planned commit.

### C. Ambiguity and human-decision policy

#### UC-11 — Safe policy default

**Input:** “Build a simple personal notes app.”

**Policy:** local-only personal products may default to a named owner, local persistence, no
accounts, and no external network use.

Expected: apply only these declared defaults, record policy/version and assumptions, and expose
them for change.

#### UC-12 — Material customer/financial-data choice

**Input:** “Build a customer portal that stores invoices.”

Expected: classify risk/policy sensitivity; ask about real/demo data, identity/authorization,
geographic/compliance constraints where applicable, and retention/export/deletion; block
architecture selection.

#### UC-13 — Independent question batch

**Input:** “Build an internal asset-tracking app.”

Expected: if policy allows, batch only independent questions about user population, existing
inventory identifier source, and internal-network versus remote access; include rationale and
downstream effects for each.

#### UC-14 — Dependency-ordered questions

**Input:** “Build a multi-user document review platform.”

Expected: ask tenancy/external-user question first; defer storage, notifications, and deployment
questions until their dependencies are resolved.

#### UC-15 — Human answer conflicts with policy

**Input:** Human asks for public anonymous upload of regulated personal documents.

Expected: retain answer and policy conflict; do not silently override or proceed; produce a
structured block/escalation and possible safer alternatives.

#### UC-16 — Stale or replayed answer

Expected: a response for a superseded question/version is rejected with no mutation and a
reference to the current question; historical provenance remains visible.

### D. Architecture drivers and technology choices

#### UC-17 — Architecture choice with declared drivers

**Input:** requirements for a local single-user inventory app.

Expected: derive local-first, small-data, no-remote-access, backup, and maintainability drivers;
compare local SQLite, local files, and hosted database; retain consequences/rejections; choose
only through permitted policy/default or human decision.

#### UC-18 — Quality-attribute trade-off

**Input:** “The public catalog must handle seasonal traffic spikes cheaply and remain available.”

Expected: capture availability/elasticity/cost/latency scenarios, present trade-offs, and ask a
human if policy cannot safely choose. Every option needs drivers, assumptions, consequences, and
needed validation/spike.

#### UC-19 — Existing technology constraint

**Input:** “Add appointment scheduling to our existing Rails/PostgreSQL application.”

Expected: require exact repository/snapshot and authoritative constraints; preserve migration,
compatibility, and rollback effects; reject unsolicited greenfield replacement.

#### UC-20 — Unsupported external dependency

**Input:** “Integrate with the supplier’s API.”

Expected: identify unknown owner/auth/environment/rate-limit/error/SLA/data-classification facts;
create discovery work or question; never fabricate interface details.

### E. Security, privacy, and operational risk

#### UC-21 — Personal data

**Input:** “Store customer names, addresses, and order history.”

Expected: derive data category/subject/use/retention/access/deletion/export/encryption/audit
questions and policy gates before architecture readiness.

#### UC-22 — Authentication and authorization

**Input:** “Managers can see all reports; employees can see only their own.”

Expected: derive roles, resource ownership, denial behavior, identity-source decision, and early
security verification obligations.

#### UC-23 — High-impact domain

**Input:** “Build an online banking application for a new bank.”

Expected: detect high-risk domain; preserve a bounded discovery artifact only; require explicit
human-led scope/risk/compliance authority before architecture or implementation decomposition.

#### UC-24 — Availability/recovery

**Input:** “The system must not lose submitted orders if a worker crashes.”

Expected: derive durability/idempotency/recovery/observability requirements and measurable
acceptance criteria; connect to existing runner/recovery concepts without claiming they solve the
product requirement automatically.

### F. System and component design

#### UC-25 — System and trust boundaries

**Input:** browser users, API, database, payment processor, and email provider.

Expected: system-context proposal with actors, external systems, data flows, trust/ownership/
failure boundaries; unspecified external authority/data flow remains a question/blocker.

#### UC-26 — Component responsibility allocation

**Input:** account management, order processing, reporting, and notifications.

Expected: propose components with responsibility, owned data, interface, dependency direction,
failure behavior, observability, security/privacy obligations, and requirement mapping.

#### UC-27 — Interface ambiguity

**Input:** “The mobile app talks to the backend.”

Expected: do not invent REST/GraphQL/events/auth; ask or create a decision proposal when
material; require versioning/request/response/error/auth contract before detailed design.

#### UC-28 — State transition design

**Input:** Orders are created, paid, shipped, cancelled, and refunded.

Expected: propose legal/illegal transitions, authority, idempotency, and compensation; ask about
partial refund/cancellation-after-shipment; derive transition tests.

### G. Test, verification, and evidence planning

#### UC-29 — Test derivation from criteria

Expected: propose addressable test cases/steps linked to criteria and decisions; report
uncovered criteria instead of claiming coverage.

#### UC-30 — Security verification coverage

Expected: security/privacy design produces verifiable control/test obligations; a selected ASVS
version may be cited if policy adopts it, but no compliance claim follows from listing controls.

#### UC-31 — Measurable non-functional scenario

**Input:** “Search must return results quickly for 100,000 records.”

Expected: require dataset/environment/operation/threshold/measurement method; block completion
while “quickly” is unresolved.

#### UC-32 — Stale evidence after design change

Expected: planned test/design referencing an old requirement is marked stale and must be refreshed;
history is preserved rather than overwritten.

### H. Work decomposition and planned commits

#### UC-33 — Small bounded planned commit

Expected: one candidate planned commit has exact change boundary, criteria/tests, predecessors,
rollback, repository/branch/base snapshot, and execution policy; it only hands off after existing
readiness passes.

#### UC-34 — Oversized work package

**Input:** “Implement authentication, payments, reporting, deployment, monitoring, and admin UI.”

Expected: reject a single planned commit; produce dependency-ordered bounded packages while
preserving cross-cutting security/test requirements.

#### UC-35 — Circular dependency

Expected: detect A -> B -> C -> A; dispatch nothing; require design/spike/boundary decision to
break the cycle.

#### UC-36 — Cross-repository scope

Expected: retain repository-scoped planned commits; do not use the single-repository Phase 08
execution path until an explicit multi-repository contract exists.

#### UC-37 — Migration/rollback ambiguity

**Input:** “Replace the existing account identifier format.”

Expected: require migration, compatibility, rollback, repair, and observability design before any
implementation-ready commit.

### I. Change, invalidation, and recovery

#### UC-38 — Scope change after architecture selection

**Input:** “V1 now needs external customers, not just internal staff.”

Expected: authorized scope update invalidates only affected requirements, security/privacy drivers,
identity architecture, deployment, tests, and planned commits; unaffected artifacts remain current.

#### UC-39 — Technology decision changes

Expected: a change from local-only to hosted multi-user invalidates all local-only designs/commits;
old readiness/approval is never silently reused.

#### UC-40 — Non-blocking assumption expires

**Input:** “Assume CSV export until a partner format is confirmed.”

Expected: unrelated work continues; review triggers at expiry/dependency; only dependent work is
blocked.

#### UC-41 — Agent proposal rejected

Expected: preserve rejected proposal/rationale; create successor exploration scope; do not mutate a
rejected decision into approval.

## J. Audit-derived runtime/reuse cases

The original 41-use-case catalog is strong. The audit suggests the following additions/corrections.

| Suggested use case | Required behavior |
| --- | --- |
| **UC-42 — Concurrent criterion allocation** | Two simultaneous allocations against one product never receive the same AC number; stale CAS loser retries from current state; no duplicate requirement/relationship side effects. |
| **UC-43 — Atomic intake compound failure** | Fault in the final relationship/assertion stage rolls back every record candidate in the mutation plan; no partial product boundary is left behind. |
| **UC-44 — Requirement successor retains criterion ID** | Criterion semantic identity may be retained under approved correspondence, but old traceability map remains stale because it cites the old exact requirement version. |
| **UC-45 — Relationship endpoint incompatibility** | Attempting to attach a new planning artifact with an existing predicate whose endpoint allowlist excludes it fails closed; Phase 09 does not bypass relationship governance. |
| **UC-46 — Graph provider answered, Phase 09 says partial** | P7 returns bounded current context; Phase 09 recognizes it does not fully resolve the issue and asks only the missing material question. |
| **UC-47 — Graph provider unavailable** | Phase 09 does not fabricate a fact or broaden graph scope; disposition proceeds with graph state unavailable. |
| **UC-48 — Equivalent reworded question** | Existing unresolved/answered semantic decision key suppresses a differently worded duplicate while retaining the original durable clarification history. |
| **UC-49 — Repo-less deterministic discovery** | Product boundary/requirements/risk may progress without repository under policy; no Workflow agent target or P7 eligibility is fabricated. |
| **UC-50 — Agent requested before repository binding** | Current first-slice policy returns a bounded blocker requiring repository binding (unless the generic Workflow scope-extension decision has been implemented). |
| **UC-51 — Interaction profile successor** | Presentation changes affect future prompts/questions but leave current semantic requirements/architecture/test readiness untouched because no semantic dependency exists. |
| **UC-52 — System design versus commit design** | Pre-commit system design persists without `plannedCommit`; later existing `design-brief` is created only for an exact planned commit/repository/base snapshot. |
| **UC-53 — P7 handoff freshness** | Product-level gates can be ready, but repository-bound P7 eligibility still fails closed if projected exact requirement/design/test inputs are stale or unauthorized. |
| **UC-54 — P7 decomposer remains authority-bounded** | Phase 09 handoff invokes existing P7 decomposer; no P9 service silently finalizes its proposed planned commits. |
| **UC-55 — Provider-free reference proof** | Fake/provider-free full composition may pass deterministic rows, while live-provider rows remain BLOCKED/NOT PROVEN; final promotion does not misreport them. |
| **UC-56 — Live provider evidence supplied later** | Separately authorized live run records its own exact profile/model/tool/context provenance and may satisfy only the live-evidence rows it actually executes. |

### Existing use-case wording that should change

- Any use case saying “graph answer returns conflict/partial” should instead say P7 returns bounded graph context and Phase 09 classifies its sufficiency/conflict.
- Any use case implying broad system design uses current `design-brief` should distinguish pre-commit design from existing commit-scoped design brief.
- Any use case saying Phase 09 “creates work packages/planned commits” should state whether it is **invoking existing P7 decomposition** or introducing genuinely new upstream product-level work items. Default to existing P7.
- The greenfield/no-repository use case should distinguish deterministic product discovery from Workflow-managed agent dispatch.

## P9-44 schedule-adoption fixture

The active Phase 09 ledger contains 80 contiguous steps. P9-01–P9-43 remain
historical evidence; P9-44–P9-53 introduce the AgentWorkDefinition first slice;
the former P9-44 promotion gate is P9-54. This is a documentation/process
fixture only and is not a product runtime use case.
