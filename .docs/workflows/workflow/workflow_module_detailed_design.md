# Vector Workflow Domain Module

## Detailed Design Specification

**Status:** Draft architecture
**Date:** 2026-09-09

## 1. Purpose

The Workflow domain module provides durable, domain-neutral coordination of work over Vector's knowledge graph.

Its responsibility is to determine which workflow-addressable domain records are actionable, prepare them for execution, schedule them deterministically, lease them to external workers, track attempts and results, apply review policy, handle waits/retries/cancellation, and preserve execution provenance.

Workflow does **not** replace domain graphs such as SDLC or Research. Domain records remain the semantic representation of work.

Instead:

> **Domain graphs describe the evolving problem and determine semantic readiness. Workflow continuously advances the ready frontier.**

A domain record such as an SDLC `work-item` or a Research `research-request` is directly workflow-addressable. Workflow must not create a duplicate generic work record merely to schedule that domain object.

The existing Vector repository already provides versioned records, governed relationships, transactional mutation plans, semantic/keyword retrieval, clarification records, execution observations, and context traversal, but it currently has no scheduler, queue, leases, durable workflow state, or worker execution model.

---

# 2. Design goals

The Workflow module SHALL:

1. Coordinate work from multiple Vector domain modules.
2. Allow domain records to become directly workflow-addressable.
3. Preserve domain ownership of readiness semantics.
4. Maintain a deterministic ready frontier and deterministic scheduling order.
5. Support many concurrent agents without global serialization.
6. Support progressive decomposition of large goals into increasingly smaller work.
7. Allow agents to dynamically create new domain records and work while workflows are running.
8. Support asynchronous human involvement without blocking unrelated work.
9. Apply independent review to agent-produced work by default.
10. Allow review requirements to be overridden explicitly when constructing work.
11. Support evaluator/revision loops independently from technical retry loops.
12. Prepare narrow, deterministic, task-specific execution context.
13. Allow optional semantic enrichment of execution context.
14. Support more expensive agent-assisted context preparation when deterministic retrieval is insufficient.
15. Preserve exact context provenance for every agent attempt.
16. Support worker failure, retry, lease expiration, cancellation, and recovery.
17. Keep authoritative workflow state in PostgreSQL so the Vector process remains disposable.
18. Keep actual LLM/tool/code execution outside the Vector server process.
19. Support SDLC, research, personal-assistant, maintenance, and future domains with the same workflow machinery.
20. Remain functional without Apache AGE.

---

# 3. Non-goals

The Workflow module SHALL NOT itself:

* invoke specific LLM providers;
* execute generated source code;
* manage Git worktrees;
* run CI pipelines;
* perform arbitrary shell execution;
* provide a container sandbox;
* implement web research tools;
* own domain-specific concepts such as requirement, design, research report, workout, or financial transaction;
* treat semantic similarity as authoritative project structure;
* maintain workflow correctness only in process memory;
* require a single Vector server instance for correctness;
* guarantee exactly-once external side effects.

External workers perform agent/tool execution.

Vector coordinates that work and records what occurred.

---

# 4. Architectural principle: domain graph + workflow overlay

Workflow and domain graphs are complementary rather than parallel representations of the same work.

Consider an SDLC graph:

```text
requirement
     │
     ▼
architecture decision
     │
     ▼
component design
     │
     ▼
interface design
     │
     ▼
implementation work item
     │
     ▼
tests / evidence
```

The SDLC module owns these records and relationships.

Workflow adds an execution overlay:

```text
                 DOMAIN GRAPH

               SDLC WI-410
                    │
             workflow-addressable
                    │
                    ▼

             WORKFLOW OVERLAY

readiness
context preparation
scheduling
attempts
leases
review
retry/revision
wait conditions
execution history
```

There SHOULD NOT normally be:

```text
SDLC WI-410
     │
   mapsTo
     │
WORKFLOW-WORK-873
```

Instead:

```text
workflow target =
{
  module: "sdlc",
  logical_type: "work-item",
  id: "WI-410"
}
```

The same model applies to:

```text
research/research-request RR-17
personal/task T-82
maintenance/reindex-job MJ-2
```

This avoids synchronization between two semantic representations of the same work.

---

# 5. Workflow-addressable domain records

A domain module MAY declare one or more record types as workflow-addressable.

Examples:

| Domain                | Workflow-addressable record |
| --------------------- | --------------------------- |
| SDLC                  | work-item                   |
| SDLC                  | design task                 |
| SDLC                  | test/validation task        |
| Research              | research-request            |
| Research              | synthesis-request           |
| Personal              | delegated-task              |
| Knowledge maintenance | revalidation request        |
| Vector operations     | embedding refresh request   |

Workflow addressability means the domain module can provide enough information for Workflow to:

* evaluate readiness;
* determine execution policy;
* determine required agent capabilities/profile;
* determine scheduling hints;
* prepare context;
* determine whether accepted execution satisfies the domain work.

---

# 6. Domain integration contract

Each participating module SHOULD contribute a workflow target provider.

Conceptually:

```text
WorkflowTargetProvider {
    supports(target)

    evaluateReadiness(target, snapshot)

    getExecutionPolicy(target)

    getSchedulingHints(target)

    buildContextPlan(target)

    getInvalidationDependencies(target)

    planAcceptedResult(target, result)
}
```

These operations SHOULD be deterministic and read-only except for an explicit completion mutation plan.

## 6.1 evaluateReadiness

Returns:

```text
{
  ready: false,
  blockers: [
    {
      code: "unanswered_clarification",
      ref: "CR-19"
    },
    {
      code: "interface_not_accepted",
      ref: "IF-22"
    }
  ]
}
```

or:

```text
{
  ready: true,
  blockers: []
}
```

Domain readiness MUST remain domain-specific.

Workflow SHALL NOT contain SDLC rules such as:

```text
"implementation requires accepted interface design"
```

That belongs to SDLC.

---

# 7. Compositional readiness

Final readiness is the conjunction of generic workflow readiness and domain readiness.

Conceptually:

```text
dispatch_ready(target) =
    generic_workflow_ready(target)
AND domain_ready(target)
AND valid_context_available(target)
```

Generic workflow conditions include:

* target not cancelled;
* target not terminal;
* retry policy not exhausted;
* no active attempt preventing another claim;
* generic workflow dependencies satisfied;
* wait conditions satisfied;
* `available_at <= now()`;
* required context available and current.

Domain conditions may include, for SDLC:

* prerequisites complete;
* required decisions resolved;
* required interfaces designed;
* blocking clarifications answered;
* required reviews accepted;
* acceptance criteria defined;
* governing artifact versions current.

The repository currently contains work-item hierarchy and `dependsOn`-style relationships but does not interpret them as scheduler readiness; the Workflow module fills precisely that gap without moving SDLC semantics into workflow.

---

# 8. Progressive decomposition

The workflow engine SHALL NOT assume a complete graph exists before execution begins.

Agentic planning proceeds through progressive elaboration.

Example:

```text
Goal
 │
 ▼
Planning
 │
 ├── persistence
 ├── API
 ├── workflow subsystem
 └── deployment
```

A design agent may then elaborate:

```text
workflow subsystem
 │
 ├── readiness model
 ├── scheduler
 ├── leases
 ├── context preparation
 ├── worker protocol
 └── review semantics
```

Further work may yield:

```text
lease protocol
 │
 ├── claim SQL
 ├── renewal
 ├── expiry
 ├── reclaim
 └── concurrency tests
```

Eventually:

```text
Implement atomic work claim

Inputs:
  D-123 lease design
  IF-48 scheduler interface
  DEC-29 concurrency policy

Acceptance:
  SKIP LOCKED claim
  max one active lease
  deterministic scheduling
  concurrent integration tests
```

Planning and design are therefore not preprocessing before workflow.

They are themselves workflow-addressable work.

The system repeatedly performs:

```text
advance ready frontier
        ↓
new knowledge/work produced
        ↓
graph changes
        ↓
re-evaluate frontier
        ↓
advance newly ready work
```

This corresponds well to agent architectures where an orchestrator dynamically decomposes tasks rather than requiring every subtask to exist in advance. Anthropic identifies orchestrator-worker decomposition and evaluator-optimizer loops as useful patterns for complex coding and research work.

---

# 9. The ready frontier

At any time, Workflow maintains a projection of the records that can advance.

Conceptually:

```text
                completed region
                       │
            ───────────┴───────────
                 READY FRONTIER
                /      |       \
               /       |        \
          design A  research B  CR-19
              │         │         │
           architect researcher  human
```

Downstream work remains blocked.

Critically, one blocked branch SHALL NOT stop unrelated branches.

For example:

```text
branch A → waiting for human
branch B → implementation ready
branch C → research ready
```

B and C continue.

---

# 10. Workflow runs

A workflow run groups one evolving effort around a root goal or target.

Examples:

```text
workflow run:
  "Implement Vector cloud service"

root target:
  sdlc/project P-4
```

or:

```text
workflow run:
  "Research authentication options"

root target:
  research/request RR-17
```

A run MAY accumulate workflow-addressable targets dynamically as agents create or connect new work.

A target MAY participate in more than one workflow run when semantically appropriate.

Per-run execution state SHALL therefore be keyed by:

```text
workflow_run_id
+
target_ref
```

rather than only by target ID.

---

# 11. Review-by-default policy

All agent-generated substantive output SHALL require review by default.

The default lifecycle is:

```text
agent execution
      ↓
candidate output
      ↓
review work
   ┌──┴───┐
   │      │
 accept  revise
   │      │
   │      └──> new production attempt
   │
   ▼
accepted work
```

Technical success is not equivalent to semantic acceptance.

Therefore:

```text
attempt completed
≠
target accepted
```

Review policy SHOULD support:

```text
required
none
n_of_m
specialized
```

Example:

```text
review_policy:
  mode: required
  profile: architecture-reviewer
  max_revision_cycles: 3
```

A work graph MAY override the default:

```text
review_policy:
  mode: none
```

for deterministic, trivial, or explicitly trusted work.

Policy precedence SHOULD be:

```text
target/work override
    >
workflow-run override
    >
domain work-type default
    >
system default
```

Reviewer work SHALL default to no recursive review, preventing:

```text
review of review
  → review of review of review
```

unless meta-review is explicitly requested.

Independent review SHOULD preferentially use a different agent execution from the producer. A policy MAY additionally require a different profile or model family.

Anthropic's evaluator-optimizer pattern provides precedent for explicitly separating production and evaluation and iterating when evaluation criteria can improve output quality.

---

# 12. Technical retries versus semantic revisions

Workflow SHALL distinguish:

## Retry

Execution did not successfully complete.

Examples:

```text
API timeout
worker crash
provider failure
tool failure
lease expiration
```

## Revision

Execution succeeded technically, but its output was rejected or judged incomplete.

Example:

```text
implementation attempt
        ↓
review
        ↓
"missing concurrency test"
        ↓
revision attempt
```

These MUST be represented differently for provenance and policy.

---

# 13. Representative agent profiles

Agent profiles are versioned execution-policy references, not long-running processes.

A profile SHOULD contain or reference:

```text
profile id/version
role
capabilities
allowed tools
domain permissions
instruction artifact
preferred model requirements
context policy
output contract
cost/effort limits
network/filesystem policy
review defaults
concurrency limits
```

Secrets SHALL NOT be persisted in the profile.

Representative profiles follow.

## 13.1 Planner / decomposer

Purpose:

```text
turn broad goals into structured work
```

Typical outputs:

* plan artifacts;
* decomposition relationships;
* preliminary work items;
* questions;
* research requests.

Usually cannot modify code.

---

## 13.2 Architecture / design agent

Purpose:

```text
transform requirements and constraints into increasingly concrete designs
```

Typical outputs:

* decisions;
* component designs;
* interface contracts;
* alternatives;
* technical questions;
* finer-grained work decomposition.

---

## 13.3 Interface designer

Purpose:

```text
define narrow contracts between independently implementable units
```

Particularly valuable before implementation decomposition.

---

## 13.4 Research agent

Purpose:

```text
investigate an explicit question and produce sourced evidence and synthesis
```

May perform:

* web search;
* documentation retrieval;
* comparative analysis;
* source validation.

Output SHOULD remain linked to the originating question/request without automatically becoming an authoritative answer.

---

## 13.5 Context curator

Purpose:

```text
prepare execution context when deterministic graph traversal plus normal semantic retrieval is insufficient
```

This is an exceptional profile rather than the default context mechanism.

Its output is a context bundle, not a domain decision.

---

## 13.6 Implementor

Purpose:

```text
perform a narrowly scoped implementation from a reviewed design and prepared context bundle
```

Usually has filesystem/Git/shell access in an isolated execution environment.

---

## 13.7 Test / validation agent

Purpose:

```text
construct or execute validation independently of implementation
```

May produce:

* tests;
* test observations;
* failure analysis;
* validation evidence.

---

## 13.8 Reviewer / evaluator

Purpose:

```text
evaluate another agent's candidate output against explicit criteria
```

Outputs:

```text
accepted
revision_required
rejected
findings
```

---

## 13.9 Synthesis agent

Purpose:

```text
combine multiple accepted research or analysis products
```

Useful for fan-out/fan-in research.

---

# 14. Cross-domain workflow example

Consider an unresolved SDLC question:

```text
CR-72
"Which authentication mechanism should the service use?"
```

You say through a voice client:

```text
"Research this before I answer."
```

The Research module creates:

```text
RR-18
```

and relates it to:

```text
CR-72 --requestsResearch--> RR-18
```

Workflow sees RR-18 as ready.

The research agent may decompose:

```text
RR-18
 ├── vendor capability research
 ├── security research
 └── mobile MCP compatibility research
```

The branches execute concurrently.

Results are reviewed.

A synthesis agent produces:

```text
RS-12
```

linked back to CR-72.

At that point:

* the SDLC agent may inspect RS-12;
* the human may inspect RS-12;
* another research iteration may be requested;
* CR-72 remains unanswered until the responsible human/agent explicitly answers it.

Research SHALL NOT silently resolve the clarification merely because relevant evidence exists.

This preserves the distinction between:

```text
evidence
interpretation
decision
human answer
```

---

# 15. Work queue formation

The work queue is a **derived execution projection**, not a second semantic graph.

The canonical domain graph determines possible work.

Workflow produces several projections:

```text
candidate
    ↓
readiness evaluated
    ↓
blocked OR ready_for_context
    ↓
context valid
    ↓
dispatchable
```

The queue SHOULD contain only work requiring execution.

Blocked work remains queryable through the readiness projection but does not need to occupy queue rows.

---

# 16. Readiness projection

A readiness entry SHOULD contain:

```text
workflow_run_id
target_ref
domain_provider
ready boolean
blocker reasons
policy version
evaluated_at
input generation/version
context state
dispatch state
```

Example:

```text
WI-21
  ready = true

WI-22
  ready = false
  blockers:
    - CR-8 unanswered

WI-23
  ready = false
  blockers:
    - WI-21 not accepted
```

Users and agents should be able to ask:

```text
why isn't WI-23 ready?
```

and receive deterministic blocker reasons.

---

# 17. Readiness invalidation

The scheduler SHALL NOT need to scan the complete knowledge graph after every write.

Participating domain modules SHOULD identify records whose readiness may be affected by a mutation.

Example:

```text
CR-8 answered
     ↓
mark dependent WI-22 dirty
     ↓
reevaluate WI-22
```

V1 MAY combine:

1. event-driven dirty-target reevaluation; and
2. periodic full reconciliation.

Periodic reconciliation provides recovery if an invalidation edge is missed.

---

# 18. Deterministic scheduling

Once work is dispatchable, selection order SHALL be deterministic given the same persisted state and scheduling-policy version.

A possible initial ordering tuple is:

```text
1 explicit user priority
2 domain priority
3 domain sequence/topological order
4 ready_at
5 stable target identifier
```

Future deterministic metrics MAY include:

```text
number of downstream nodes unblocked
critical-path contribution
resource class
deadline
```

Semantic similarity or an LLM MUST NOT determine work ordering.

An `ORDER BY` is essential to deterministic database selection; PostgreSQL explicitly notes that limited queries without a predictable ordering can return differing subsets.

---

# 19. Parallel execution

Deterministic ordering SHALL NOT imply serial execution.

Example:

```text
ready order:

1 WI-103
2 WI-118
3 WI-124
4 WI-137
5 WI-141

available execution slots = 3
```

Workers may claim:

```text
WI-103
WI-118
WI-124
```

concurrently.

The remaining frontier retains deterministic order.

---

# 20. Work claiming and PostgreSQL concurrency

Worker claims SHOULD use atomic PostgreSQL row locking.

The expected implementation pattern is conceptually:

```sql
SELECT ...
FROM workflow_queue
WHERE dispatchable = true
  AND available_at <= now()
  AND required_profile IN (...)
ORDER BY ...
FOR UPDATE SKIP LOCKED
LIMIT 1;
```

followed in the same short transaction by creation of the lease and attempt.

PostgreSQL explicitly documents `SKIP LOCKED` as useful for avoiding lock contention among multiple consumers of queue-like tables.

Correctness SHALL NOT depend on only one scheduler or Vector process existing.

---

# 21. Dispatch architecture

Actual agent execution SHOULD be performed by a separate process.

Recommended baseline:

```text
                    Vector Service
                         │
                  workflow queue
                         │
                  claim-next API
                         │
                         ▼
                Agent Runner Service
                  /      |       \
                 /       |        \
          research   coding     reviewer
           worker     worker      worker
```

The separate process may be called:

```text
vector-agent-runner
```

or equivalent.

The runner is responsible for:

* advertising the profiles/capabilities it can execute;
* claiming work;
* obtaining prepared context;
* launching the appropriate LLM/tool environment;
* maintaining its lease;
* submitting results;
* reporting failures;
* terminating or cleaning execution sandboxes.

Vector SHALL NOT need to know how to start an LLM process or container.

---

# 22. Pull-based dispatch

V1 SHOULD use a pull model.

The runner asks Vector:

```text
claim the highest-ranked work
that I am capable of executing
```

Example request:

```text
worker_instance = runner-3
profiles = [
  implementor-v4,
  tester-v2,
  reviewer-v3
]
max_claims = 1
```

Advantages:

* natural worker backpressure;
* Vector does not need worker discovery;
* workers may run locally or remotely;
* no outbound Vector credentials are required;
* atomic claiming is simple;
* multiple runner instances compete safely;
* scaling workers does not change Vector architecture.

---

# 23. Worker claim protocol

Recommended sequence:

```text
1 runner requests claim
       ↓
2 Vector revalidates target
       ↓
3 Vector confirms context bundle current
       ↓
4 short transaction:
       select queue row
       create attempt
       create lease
       remove/mark queue entry
       ↓
5 return:
       attempt ID
       target
       profile version
       context bundle
       execution policy
       lease information
       ↓
6 runner starts execution
       ↓
7 runner heartbeats lease
       ↓
8 runner submits result
       ↓
9 Vector stores candidate outcome
       ↓
10 review created if required
```

No database transaction remains open while an LLM or tool executes.

---

# 24. Leases

A lease SHOULD include:

```text
attempt_id
worker_instance
claimed_at
expires_at
heartbeat_at
claim_token
```

Only possession of the current claim token may renew or complete the attempt.

If the runner disappears:

```text
lease expires
    ↓
attempt marked abandoned/timed_out
    ↓
retry policy evaluated
    ↓
target becomes dispatchable again
```

The system provides at-least-once work execution.

Exactly-once external side effects are not assumed.

Workers MUST use idempotency keys when performing externally visible operations where duplication would matter.

---

# 25. Context preparation as a first-class preflight stage

Context preparation SHALL be explicitly separated from work readiness and execution.

Planning-time synthesis and execution-time handoff are also separate concerns. A
planner, decomposer, explorer, or context curator MAY use inference to propose design,
questions, context, or an execution-package draft. Such material remains attributed
inference with exact source references, model/profile/version, uncertainty, and review
or policy disposition. Before execution, the domain finalizes one exact execution
package on the target; deterministic preparation validates, redacts, budgets, and
renders that finalized package without silently re-synthesizing its intent.

A target may be:

```text
domain_ready
```

without yet being:

```text
dispatch_ready
```

The transition is:

```text
domain ready
     ↓
context preparation
     ↓
context valid
     ↓
dispatchable
```

This is particularly important for implementation agents, where narrow context is a core mechanism for keeping the work scope small and reducing irrelevant project information.

---

# 26. Context preparation modes

Three modes are proposed.

## Mode A — deterministic graph context

Default for ordinary work.

Uses:

* exact domain relationships;
* exact current record versions;
* governing requirements;
* designs;
* decisions;
* prerequisite outputs;
* accepted clarifications;
* acceptance criteria;
* directly relevant evidence.

No LLM is required.

Example:

```text
WI-91
 ├── implements → D-40
 ├── governedBy → DEC-12
 ├── satisfies → REQ-17
 ├── dependsOn → WI-87
 └── clarifiedBy → CR-72
```

---

## Mode B — deterministic + semantic enrichment

Uses Mode A as authoritative base context, then performs bounded semantic or hybrid search for potentially relevant information.

The repository already has pgvector semantic retrieval and keyword/hybrid search but does not currently provide a persisted task-specific context-selection policy or context snapshot mechanism.

Semantic results MUST be treated as candidates, not authority.

Context SHOULD distinguish:

```text
AUTHORITATIVE CONTEXT
  explicitly related records

ENRICHMENT CONTEXT
  potentially relevant semantic matches
```

Semantic enrichment MUST NOT make a blocked target ready.

For example, semantic search finding a similar architectural decision does not satisfy a required explicit decision relationship.

---

## Mode C — agentic context curation

Some complex tasks may be impossible to decompose further yet have too much potentially relevant context for a fixed retrieval policy.

In that case Workflow MAY create context preparation as its own work.

Example:

```text
target WI-205
    │
    ▼
context-preparation CP-19
    │
    ▼
context-curator agent
    │
    ▼
reviewed context bundle CB-91
    │
    ▼
WI-205 becomes dispatchable
```

The context-curator receives a minimal deterministic bootstrap context and may:

* formulate semantic queries;
* inspect related records;
* compare candidate relevance;
* eliminate irrelevant history;
* identify missing context;
* request clarification if necessary.

Because this is agent-generated substantive output, the normal review default applies unless explicitly overridden.

---

# 27. Context preparation should not usually consume an execution worker

Modes A and B SHOULD normally run inside the Vector service as bounded background preparation operations.

They are retrieval/composition operations, not agent work.

Mode C uses an external agent runner.

This yields:

```text
ready_for_context
       │
       ├── A/B → internal ContextPreparationService
       │
       └── C   → context-curator work
                       │
                       ▼
                 context bundle
       │
       ▼
dispatchable target
```

---

# 28. Immutable context bundles

Every attempt SHALL use an immutable context bundle.

A context bundle SHOULD capture:

```text
bundle ID
target exact version
workflow run
context policy/version
profile version
authoritative source exact refs
enrichment source exact refs
search mode
search query/query derivation
embedding model/version
retrieval parameters
scores where applicable
selection timestamp
token/size budget
rendering/template version
```

This makes it possible to answer:

```text
What exactly did this agent know when it made this change?
```

The final prompt may be rendered from the context bundle plus exact agent-profile version.

For implementation work, the target's finalized execution package SHOULD be included or
referenced exactly. It may contain reviewed inference-produced planning/design prose,
but the handoff renderer is deterministic over that package, the context bundle, policy,
and attempt-specific controls. It adds the assigned base revision/workspace, allowed
capabilities, stop contract, validation checkpoints, lease identity, and budgets.

---

# 28.1 Approval and dispatch policy

Human approval is not a universal workflow prerequisite. A selected versioned domain
or workflow policy determines whether a finalized target may auto-dispatch, needs a
human question, needs human approval, needs more design, needs a smaller target, or is
blocked.

Deterministic hard gates always win: required artifacts/clarifications/predecessors,
exact snapshot and context freshness, redaction and budget rules, allowed capability
policy, and write-scope availability cannot be overridden by model confidence. A policy
MAY consume attributed inference signals—such as ambiguity, risk, complexity, or
expected execution confidence—only when it declares their producer/profile/version,
input provenance, uncertainty treatment, threshold, and escalation outcome. Inference
can request human attention or more work; it never grants itself approval or makes a
hard-blocked target dispatchable.

---

# 29. Context staleness

Context bundles SHALL be invalidated when a dependency designated as material changes.

Example:

```text
CB-91 uses D-40@v7

D-40 becomes v8
      ↓
CB-91 stale
      ↓
WI-205 no longer dispatchable
      ↓
context re-prepared
```

The relevant domain provider supplies material invalidation dependencies.

Unrelated knowledge changes SHOULD NOT invalidate a bundle.

For semantic enrichment, a newly inserted semantically similar record SHOULD NOT automatically invalidate every existing bundle. Such aggressive invalidation would make execution unstable.

---

# 30. Context and execution claim race

Immediately before a lease is created, Vector SHALL revalidate:

```text
domain readiness
workflow readiness
target version
context bundle validity
review policy
```

If any changed after queue formation:

```text
do not claim
mark target dirty
recompute
```

This prevents stale ready projections from becoming stale executions.

---

# 31. Context pack structure for implementation

A representative implementation context pack:

```text
TARGET
  WI-91@v4

GOAL
  Implement WorkClaimService

REQUIREMENTS
  REQ-17@v4

DESIGN
  D-40@v7

INTERFACES
  IF-11@v3

DECISIONS
  DEC-12@v2

HUMAN CLARIFICATIONS
  CR-72@v3

PREREQUISITE OUTPUTS
  WI-87 result

ACCEPTANCE CRITERIA
  ...

TEST EXPECTATIONS
  ...

SEMANTIC ENRICHMENT
  optional supporting material

ALLOWED SCOPE
  files/components/interfaces

EXPECTED OUTPUT
  ...

REVIEW POLICY
  reviewer-v3 required
```

This should be substantially preferable to sending the implementation agent an entire project history.

---

# 32. Work completion

An external implementor normally creates one or more candidate commits in its assigned
isolated branch/workspace. The runner independently observes each candidate OID and
executes policy-declared validation checkpoints against that exact candidate. Working
tool feedback remains useful to the implementor, but only runner-captured command and
snapshot observations form the authoritative validation history.

```text
candidate commit N
  → runner captures OID/diff/snapshot
  → runner executes declared validation
  → runner ingests observed result
  → pass: candidate completion evaluation
  → fail within repair budget: bounded sanitized feedback to implementor
                              → candidate commit N+1
```

Candidate commits are append-only attempt history; the initial system SHOULD not amend
or overwrite an already observed candidate. A failing observation is not proof that the
agent is unhealthy, and a passing observation is not automatic acceptance.

Worker completion creates a **candidate result**.

The result does not automatically complete the domain target.

```text
worker result
    ↓
candidate
    ↓
review required?
   / \
 yes  no
 │     │
review │
 │     │
accepted
   \   /
    ↓
domain completion plan
```

The participating domain provider determines the semantic mutation required to mark its target complete or accepted.

This protects domain invariants.

---

# 33. Dynamic child work

Workers MAY create additional work through ordinary domain mutations.

Example:

```text
architecture task
      ↓
agent discovers three interfaces
      ↓
creates:
  IF-design-1
  IF-design-2
  IF-design-3
      ↓
Workflow detects new addressable records
      ↓
ready frontier expands
```

The workflow graph therefore evolves dynamically.

---

# 34. Fan-out / fan-in

Workflow SHOULD support parallel child work.

Example research request:

```text
RR-18
 ├── security research
 ├── compatibility research
 └── implementation research
```

A synthesis target may specify:

```text
depends on all three
```

Future policies MAY allow:

```text
all
any
N-of-M
quorum
```

V1 can begin with `all` dependencies.

---

# 35. Human waits

Human interactions SHOULD be represented as durable conditions rather than worker processes.

Example:

```text
WI-91
   blocked by CR-72

CR-72 answered
     ↓
readiness invalidation
     ↓
WI-91 reevaluated
```

No worker should remain allocated while waiting for the human.

Vector's existing clarification model already preserves versioned questions/answers and affected references, but currently lacks automatic scheduler resume semantics.

---

# 36. Generic wait conditions

Workflow SHOULD eventually support:

```text
domain_condition_satisfied
target_accepted
clarification_answered
human_approval_received
review_accepted
external_event_received
scheduled_time_reached
artifact_observed
```

The domain provider determines whether domain-specific conditions are satisfied.

---

# 37. Cancellation and supersession

Cancellation SHALL preserve history.

Possible states:

```text
requested
blocked
preparing_context
dispatchable
leased
running
awaiting_review
revision_required
accepted
failed_terminal
cancelled
```

Cancellation behavior:

```text
queued target
    → remove from dispatch

leased/running
    → mark cancellation requested
    → runner notified on heartbeat
    → runner terminates when safe

completed evidence
    → never deleted
```

Parent cancellation policy SHOULD be configurable:

```text
cancel descendants
leave descendants
cancel only exclusively-owned descendants
```

---

# 38. Workflow operational state versus Vector knowledge

High-frequency operational scheduler state SHOULD use dedicated relational tables.

Examples:

```text
workflow_target_state
workflow_readiness_projection
workflow_queue
workflow_leases
workflow_dirty_targets
worker_heartbeats
```

These are not themselves normal knowledge artifacts.

Meaningful semantic events SHOULD be preserved as canonical records or provenance:

```text
workflow run
work attempt
context bundle
agent profile/version
candidate result
review
failure
accepted completion
```

A heartbeat should not create an immutable knowledge record every 20 seconds.

---

# 39. Proposed canonical workflow records

Initial candidates:

```text
workflow-run
agent-profile
work-attempt
context-bundle
workflow-policy
```

Potential later types:

```text
workflow-template
schedule-definition
workflow-evaluation
```

Existing SDLC `execution-run` SHOULD NOT automatically be reused as a workflow attempt.

The repository defines `execution-run` as an observed external invocation/result record rather than resumable workflow-attempt state.

The two may be related:

```text
workflow attempt
      │
   observedAs
      ▼
execution-run
```

where appropriate.

---

# 40. Proposed operational tables

Conceptual tables:

```text
workflow_run_targets
workflow_readiness
workflow_queue
workflow_attempt_runtime
workflow_leases
workflow_dirty_targets
workflow_context_builds
workflow_wait_conditions
```

Exact normalization belongs in the implementation schema design.

All authoritative scheduling state MUST live in PostgreSQL.

No in-memory queue is canonical.

---

# 41. Scheduler execution

The Vector service contains a lightweight scheduler loop responsible for:

```text
consume dirty targets
evaluate readiness
prepare normal context
update projections
expire leases
make retries available
generate required reviews
perform periodic reconciliation
```

If more than one Vector service process exists, scheduler work MUST remain safe through row-level locking/advisory coordination.

The system SHOULD work identically with:

```text
1 Vector process
```

or:

```text
N Vector processes
```

even if V1 deployment uses one.

---

# 42. Worker service architecture

The recommended initial cloud deployment is:

```text
┌───────────────────────────────┐
│ Vector Service                │
│                               │
│ MCP / HTTP                    │
│ module registry               │
│ retrieval                     │
│ workflow scheduler            │
│ context preparation           │
│ PostgreSQL pool               │
└───────────────┬───────────────┘
                │
                ▼
          PostgreSQL
          + pgvector


┌───────────────────────────────┐
│ Agent Runner                  │
│                               │
│ claim loop                    │
│ provider adapters             │
│ execution slots               │
│ sandbox integration           │
│ tool integration              │
└───────────────┬───────────────┘
                │
         ┌──────┼──────┐
         ▼      ▼      ▼
       LLM    tools   code
```

These may use the same source repository but SHOULD remain separately deployable processes.

---

# 43. Why dispatch remains separate

Embedding scheduling into Vector provides strong graph and transactional synergy.

Embedding actual execution would create undesirable coupling to:

* provider APIs;
* long-running network calls;
* sandboxing;
* shell execution;
* Git;
* credentials;
* resource-heavy workloads;
* model-specific behavior.

Keeping dispatch external allows the Vector server to remain a low-latency state/control service.

Temporal and other durable engines similarly distinguish durable workflow state from failure-prone external activities, although this design implements a narrower PostgreSQL-native control model rather than adopting Temporal itself.

---

# 44. Worker HTTP API

Machine workers SHOULD use a dedicated HTTP API rather than MCP for the hot execution protocol.

Candidate endpoints:

```text
POST /workflow/claim

POST /workflow/attempts/{id}/started

POST /workflow/attempts/{id}/heartbeat

POST /workflow/attempts/{id}/complete

POST /workflow/attempts/{id}/fail

POST /workflow/attempts/{id}/release

GET  /workflow/attempts/{id}/context

GET  /workflow/targets/{ref}/readiness

GET  /workflow/runs/{id}/status
```

`POST /workflow/claim` SHOULD normally return the context bundle directly when reasonably sized.

---

# 45. MCP interface

MCP is primarily the human/interactive agent semantic surface.

Candidate generic operations:

```text
workflow_status

list_ready_work

explain_work_readiness

list_blocked_work

list_running_work

cancel_work

reprioritize_work

get_work_history

get_context_bundle

get_workflow_run
```

Domain-specific operations remain with their modules:

```text
sdlc.answer_clarification
research.request
sdlc.create_work_item
```

MCP clients SHOULD NOT normally claim worker leases.

---

# 46. Agent runner capabilities

The runner SHOULD expose its executable profile set when claiming.

Examples:

```text
runner-a:
  research-v2
  reviewer-general-v3

runner-b:
  implementor-typescript-v4
  tester-node-v2

runner-c:
  architecture-v3
  planner-v2
```

Vector filters dispatchable work accordingly.

This supports heterogeneous workers without creating physical queues for every profile.

---

# 47. Work availability is capability-sensitive

There is not necessarily one universal queue.

Conceptually:

```text
all dispatchable targets
          │
          ├── researcher sees RR-18
          ├── implementor sees WI-91
          └── reviewer sees RV-52
```

Queue selection is:

```text
dispatchable
AND worker capable
ORDER BY deterministic scheduling key
```

---

# 48. Research workflow representative use case

Human:

```text
"Research whether technology X is appropriate."
```

Research module creates `RR-30`.

Workflow:

```text
RR-30 ready
      ↓
researcher claims
      ↓
researcher decomposes if useful
      ↓
parallel research work
      ↓
candidate reports
      ↓
reviews
      ↓
synthesis
      ↓
review
      ↓
RR-30 accepted
```

Later, unrelated domains can link to or retrieve the research.

---

# 49. SDLC progressive design representative use case

```text
feature
   ↓
planning work
   ↓
review
   ↓
high-level design
   ↓
questions/research
   ↓
review
   ↓
component/interface decomposition
   ↓
review
   ↓
small implementation targets
   ↓
context preparation
   ↓
implementation
   ↓
test
   ↓
review
   ↓
accepted completion
```

The implementation frontier advances only where all applicable SDLC readiness rules are satisfied.

---

# 50. User iteration through voice

A mobile LLM client may ask:

```text
"What currently needs my input?"
```

Vector returns human-ready items.

The user can say:

```text
"For CR-72, don't answer it yet. Research OAuth versus API keys."
```

The Research module creates RR-18 and links it to CR-72.

Agents advance RR-18 independently.

Later:

```text
"Summarize the research linked to CR-72."
```

The user may then:

* request more research;
* ask an agent to analyze the evidence;
* provide an answer;
* defer the decision.

Workflow state therefore provides the bridge between asynchronous voice interaction and autonomous background work.

---

# 51. Failure and recovery model

Vector restart:

```text
no work lost
```

because queue/leases/attempts live in PostgreSQL.

Runner restart:

```text
lease expires
→ retry
```

Database transient failure:

```text
request retries according to API policy
```

Duplicate completion request:

```text
idempotency key
→ same result
```

Worker completes external action but crashes before reporting:

```text
possible repeated execution
```

Therefore external effects require domain-specific idempotency or observation/reconciliation.

---

# 52. Reconciliation

The workflow subsystem SHOULD periodically verify:

```text
leases without active attempts
expired leases
dispatchable targets missing queue rows
queue rows for no-longer-ready targets
context bundles now stale
reviews missing for candidate outputs
terminal work incorrectly queued
dirty targets not reevaluated
```

This makes projections repairable rather than trusted blindly.

---

# 53. Observability

Every attempt SHOULD carry:

```text
workflow_run_id
target_ref
attempt_id
worker_instance
profile exact version
context_bundle_id
correlation_id
lease_id
```

Logs and traces across Vector and the Agent Runner use the same correlation identifiers.

Users should be able to reconstruct:

```text
goal
→ work
→ context
→ agent attempt
→ outputs
→ review
→ revision
→ accepted result
```

For an implementation attempt, reconstruction SHOULD distinguish agent-claimed fields
from runner-observed facts: candidate commit sequence/OIDs, workspace/base/post-run
snapshots, command start/end/exit/timeout, captured output locator/digest, ingestion
receipt, repair-loop count/budget, and candidate/review disposition. An implementor
reports only to the runner host. The runner uses its authenticated, lease-scoped
workflow/ingestion capability to submit these facts; the agent never needs raw
PostgreSQL credentials or unrestricted workflow mutation authority.

---

# 54. Security model

Initial deployment is single-user, but many autonomous agents exist.

Therefore Vector still requires:

* authenticated runner identity;
* scoped API credentials;
* immutable actor/provenance attribution;
* no raw database credentials in agent prompts;
* no administrative module/schema operations for ordinary agents;
* capability-specific tool policy;
* secrets held by the runner, not Vector records;
* explicit human attribution for human answers/approvals.

Single-user does not imply trusting every agent equally.

---

# 55. Scheduling and cost controls

Workflow policy SHOULD eventually support:

```text
maximum concurrent attempts by profile
maximum concurrent attempts by workflow
maximum retry count
maximum revision count
priority
cost class
execution timeout
```

This permits, for example:

```text
implementors: 4 concurrent
researchers: 8
reviewers: 4
architecture agents: 2
```

without changing workflow semantics.

---

# 56. Default execution policy

Suggested initial system defaults:

```text
agent output review: required

review output review: none

technical retries:
  bounded

revision cycles:
  bounded

human wait:
  indefinite unless explicitly expired

lease:
  renewable and expiring

semantic enrichment:
  optional by work type

agentic context curation:
  exceptional

planning synthesis:
  inference permitted with attributed provenance and policy/review disposition

implementation handoff:
  deterministic validation/redaction/rendering of finalized execution package

human approval:
  policy-selected; not a universal dispatch prerequisite

scheduling:
  deterministic

external execution:
  pull-based runner
```

---

# 57. Initial implementation sequence

A practical implementation order is:

## Delivery-ledger ownership and the SDLC reference implementation

This document remains the authoritative generic Workflow architecture: it defines
domain-neutral target, queue, attempt, lease, context, runner, review, and recovery
semantics. It is not a second implementation ledger.

The first implementation is intentionally interlaced with the SDLC domain because
SDLC `planned-commit` is the first reference workflow target. Delivery ordering,
requirements, evidence, and standalone implementation prompts for this reference
implementation are maintained in
[`../sdlc/phases/06/`](../sdlc/phases/06/README.md) and
[`../sdlc/phases/07/`](../sdlc/phases/07/README.md), including their `todo.md` and
`steps/` directories. Those ledgers map each delivery item to the W-series below;
when an interlaced ledger and this document disagree on a generic invariant, this
document must be reconciled before implementation proceeds.

This arrangement does not make Workflow an SDLC subsystem. Workflow state, APIs,
operational tables, migrations, and scheduler behavior remain domain-neutral and
core-owned where a generic storage capability is required. SDLC supplies the first
`WorkflowTargetProvider`, its readiness/completion semantics, and its evidence
interpretation through public facades only. A later domain module must be able to use
the same Workflow contracts without SDLC vocabulary, policy, or private DDL.

Phase 06 proves the narrow automatic execution happy path through W1–W6; Phase 07
extends that path through W7 and selected bounded W9/W10 capabilities. W8 and broad
W9/W10 capabilities remain separately deferred until the first reference path has
repeatable evidence.

### Phase W1 — workflow target contract

Implement:

```text
workflow-addressable target
domain provider interface
readiness result
execution policy
scheduling hints
```

### Phase W2 — readiness projection

Implement:

```text
dirty target tracking
domain + generic readiness
blocker explanations
periodic reconciliation
```

### Phase W3 — deterministic queue

Implement:

```text
dispatchable projection
stable scheduling key
queue formation
```

### Phase W4 — attempts and leases

Implement:

```text
claim-next
SKIP LOCKED
attempt records
lease renewal
expiry/reclaim
concurrency tests
```

### Phase W5 — context bundles

Implement:

```text
deterministic context
immutable bundles
staleness
context policy
```

### Phase W6 — Agent Runner

Implement:

```text
pull loop
profile/capability matching
worker execution API
heartbeat
complete/fail
```

### Phase W7 — review-by-default

Implement:

```text
candidate completion
automatic review generation
accept/revise
revision cycles
review overrides
```

### Phase W8 — semantic context enrichment

Implement:

```text
hybrid retrieval candidates
bounded selection
retrieval provenance
```

### Phase W9 — agentic context preparation

Implement:

```text
context-curator profile
context-preparation work
reviewed context bundles
```

### Phase W10 — waits and cross-domain flows

Implement:

```text
clarification waits
human approval
research-to-SDLC linking
dynamic child work
fan-out/fan-in
```

---

# 58. Required test scenarios

The workflow implementation SHALL include tests for at least:

1. Identical persisted state produces identical readiness and ordering.
2. Domain readiness blockers prevent queue formation.
3. Updating a blocker makes downstream work ready.
4. Ten simultaneous claimers cannot acquire the same target.
5. `SKIP LOCKED` permits parallel claims of separate targets.
6. Expired lease becomes reclaimable.
7. Active lease prevents duplicate active attempt.
8. Duplicate completion is idempotent.
9. Worker crash leaves workflow recoverable.
10. Vector service restart loses no runnable work.
11. Two Vector server instances remain correct.
12. Review is generated by default.
13. Explicit review override suppresses review.
14. Revision is distinct from technical retry.
15. Rejected output results in a new revision attempt.
16. Required context bundle is immutable.
17. Material dependency update invalidates context.
18. Unrelated update does not invalidate context.
19. Semantic enrichment does not satisfy semantic readiness.
20. Agentic context preparation can block original execution until accepted.
21. Human clarification blocks only dependent work.
22. Unrelated frontier branches continue.
23. Research request created from SDLC clarification progresses independently.
24. Research completion does not automatically answer the clarification.
25. Dynamic decomposition adds new work to the active run.
26. Cancellation leaves prior evidence/history intact.
27. Periodic reconciliation repairs intentionally corrupted projections.
28. Queue ordering remains deterministic under concurrent claims.

---

# 59. Key architectural decisions

This specification recommends the following as design decisions:

**D1. Domain records are directly workflow-addressable.**

No generic mirror work record is required for every domain work item.

**D2. Domain modules own semantic readiness.**

Workflow owns generic execution readiness.

**D3. Work queues are projections, not semantic authority.**

They can be rebuilt.

**D4. Scheduling is deterministic.**

LLMs do not choose queue ordering.

**D5. Reviews are required by default for agentic output.**

Explicit target/run policy may override.

**D6. Context preparation is a distinct preflight stage.**

It may be deterministic, semantically enriched, or agent-curated.

**D7. Context bundles are immutable and version-specific.**

Every attempt records the exact bundle used.

**D8. Actual execution is external.**

A pull-based Agent Runner claims work from Vector.

**D9. PostgreSQL is authoritative for queue, lease, and attempt state.**

Correctness never depends on one in-memory scheduler.

**D10. Workflow is cross-domain infrastructure.**

SDLC, Research, Personal, and future modules consume the same workflow machinery.

---

# 60. Remaining detailed-design questions

Several choices should be resolved during schema/interface design rather than at the architectural level:

1. Exact representation of workflow target references.
2. Whether `agent-profile` belongs to Workflow or a separate Agents module.
3. Exact scheduling key and user-priority semantics.
4. Whether work targets can participate concurrently in multiple active workflow runs.
5. Exact domain completion-provider contract.
6. How much of the final rendered prompt versus source references belongs inside a context bundle.
7. Exact semantic-search provenance retained for enriched context.
8. When Mode-B context preparation runs proactively versus lazily.
9. Default lease duration and heartbeat policy.
10. Default retry and revision limits.
11. Cancellation propagation rules.
12. Whether generic wait conditions are canonical Vector records or dedicated workflow relational rows.
13. Whether runner capability discovery is persisted or supplied only at claim time.
14. Whether Agent Runner is one generic service with adapters or separate role-specific runner deployments.

None of these questions changes the primary module boundary described above.

---

# 61. Summary architecture

```text
                          HUMAN
                 Claude / ChatGPT / etc.
                          │
                         MCP
                          │
                          ▼

┌────────────────────────────────────────────────────────────┐
│                     VECTOR SERVICE                         │
│                                                            │
│  Core knowledge / retrieval                               │
│                                                            │
│  Domain modules                                            │
│    SDLC       Research       Personal       ...            │
│      │           │              │                          │
│      └───────────┴──────────────┘                          │
│                  │                                         │
│           workflow-addressable                             │
│                  │                                         │
│                  ▼                                         │
│  Workflow Module                                           │
│    readiness providers                                     │
│    ready frontier                                          │
│    context preparation                                     │
│    deterministic scheduler                                 │
│    attempts / leases                                       │
│    waits / retries                                         │
│    review policy                                           │
│                  │                                         │
└──────────────────┼─────────────────────────────────────────┘
                   │
                   ▼
              PostgreSQL
              + pgvector

                   ▲
                   │ HTTP claim/result protocol
                   │
┌──────────────────┴─────────────────────────────────────────┐
│                    AGENT RUNNER                            │
│                                                           │
│   execution slots                                         │
│      │             │              │                       │
│      ▼             ▼              ▼                       │
│  researcher    implementor      reviewer                  │
│      │             │              │                       │
│     LLM         sandbox          LLM                      │
│     web        Git / tools                                │
└────────────────────────────────────────────────────────────┘
```

The resulting system is a **durable work graph layered directly over Vector's evolving knowledge graph**.

Domain modules determine what work means and when it is semantically ready.

Workflow determines which ready work should advance, prepares a reproducible context, dispatches it safely to external execution, applies review and recovery policy, and records what happened.

External agents perform the work.

The knowledge graph evolves as a consequence.

That evolution creates the next ready frontier.
