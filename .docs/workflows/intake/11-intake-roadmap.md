# Vector intake delivery roadmap

Local working draft · 17 December 2026 · Companion [10-intake-and-hot-upgrade.md](10-intake-and-hot-upgrade.md)

The eight milestones remain the release units. The 43 original proposals retain their keys. Two additional sdlc proposals cover independent failure modes. The evidence criteria below are part of each item. Measurements are collected with the feature they exercise. Large load runs, new agent machinery and autonomous publishing stay off the M1 path.

See [repository reconciliation](12-integration-review.md) for provenance and [design](10-intake-and-hot-upgrade.md) for the concurrency, isolation and measurement protocol.

## What to ship first

A user submits a known document with one command. It becomes a validated domain record with provenance and a required relationship. An existing work definition discovers the exact output and a worker completes a visible follow-up. The user can inspect every step with one receipt. Deliver this before generalizing repository creation, hot loading or graph execution.

Use one fixture family throughout. Start with a text or JSON service report and a known vehicle in an installed test domain. An unsupported inspection subtype, a genuinely new domain and a changed mileage representation exercise later milestones. Run the first demonstration with a real disposable PostgreSQL database, one Vector server and a worker. Use synthetic data and a deterministic follow-up. No external provider account is needed.

### First acceptance scenario

Proposed M1 command, assuming the pilot type and its relationship are installed and a vehicle with logical ID vehicle_19 exists in the namespace.

```sh
vector intake submit --namespace pilot --file service-report.json --type service-report --key shop-142 --wait linked --json
```

The fixture contains a date, mileage and exact vehicle ID. The pilot definition declares how the vehicle ID maps to a required governed edge. An ordinary follow-up definition creates one idempotent review marker keyed by the output version. Assert the following from committed data and the worker history.

1. The receipt references the original content and one output. The report points to both the receipt item and the specified vehicle.
2. The consumer could not claim the output before the required edges existed. It saw the linked version after commit and wrote one review marker.
3. Dropping the client response and repeating the command returns the same receipt. Reusing shop-142 with changed bytes returns a conflict.
4. An unknown vehicle retains the document with a visible reason and no downstream effect. A missing registered schema never results in an unvalidated domain write. The first cut may use an operator correction and an explicit resume action. M2 supplies questions and automated routing.

### Milestones, each independently demonstrable

| Gate | What the operator can do at release | Remaining manual step | Exit demonstration |
| --- | --- | --- | --- |
| M1 | Submit a supported document once and see a downstream result | Select installed type and supply exact required references | Kill the worker after the record commits. Retry the same command. Observe one output, one provenance edge, one required link and one completed effect |
| M2 | Submit untyped documents and resolve only uncertain cases | Answer questions and authorize model policy | A known document auto-routes, an ambiguous one waits, an unknown one is held. Restart and answer without resubmission |
| M3 | See which managed repositories have usable releases and why others are blocked | Register an existing repository, authorize its baseline and run a human release | Add a tag after observing the branch tip. With notifications disabled, a scheduled scan detects it once, verifies it and previews affected namespaces |
| M4 | Upgrade live and unblock held documents without restarting | Approve a verified additive release | Upgrade with PID unchanged. Force a failed confirmation and recover the old version. A subsequent good release wakes only covered items |
| M5 | Extend an existing domain from a gap through a reviewed sdlc request | Keep dispatcher available and approve release or exceptional changes | Two matching holds produce one committed request. Lose the filing response. Repair the mapping and finish both items from the eventual tag |
| M6 | Approve a new domain once and watch its first document finish | Approve new scope and any policy-restricted publication or code | Interrupt after bind. Resume the same repository, start one authorized dispatcher, generate the first usable release, install it and process the original receipt |
| M7 | Run routine extensions unattended and see bottlenecks and repairs | Decide exceptions and review abnormal cost, trust or meaning changes | Prevent notifications, interrupt a dispatcher and stall a cursor. Recover within configured limits. Quarantine a moved tag without disturbing the live release |
| M8 | Upgrade while long leases continue and evolve existing data online | Review semantic migrations, destructive changes and unresolved records | Complete an old lease under its pin, restart during a backfill and reject early removal. Preserve a concurrent edit and prove all namespaces ready before contraction |

Ship each milestone as soon as its own evidence is complete. Start read-only release detection and the two existing upgrade fixes alongside M1. M3 can ship before M2. M4 needs M1, the hold/resume slice of M2 and M3. M5 can deliver draft preparation earlier. M6 builds on M5. M7 and M8 can progress independently after their prerequisites below. Every increment retains the manual controls from earlier ones.

### Evidence collected at each gate

| Gate | Minimum evidence with the feature | Evidence that can wait |
| --- | --- | --- |
| M1 | V01–V04 deterministic fixture, real queue and PostgreSQL assertions, serial and contended timing, replay and lease-loss case | Worker sweep, provider, graph runtime and unattended delivery |
| M2 | V05–V07 labels, direct-call trace, counted unknowns, holds and recovery after restart | Optional graph comparison and paid evaluations |
| M3 | V08–V10 immutable source manifest, repeated and missed scan, trust rejection and preview | Remote mirror and automatic publication |
| M4 | V11–V15 forced transaction failures, drain duration, confirmation, rollback and resume evidence | Long-lease overlap and migrations |
| M5 | V16–V17 real request-to-recovery trace through a verified installed bundle, S07 coverage and gate costs | Unattended dispatcher, automatic release and independent team adoption |
| M6 | V18–V19 clean-host installation, duplicate provisioning test, one dispatcher and enforced controller boundary via S05, S08 and S09 | Fleet-wide promotion |
| M7 | V20–V21 control and fault runs with bounded repairs, operator intervention counts, resource limits and host capacity sweep | Evidence of sustained independent use over longer observation windows |
| M8 | V22–V24 saturated workers, retained leases, online migration, namespace lag and late-writer proof | Optional higher-scale profiles justified by demand |

S07 is a repeatable bundle verification activity. Its M5 subset contains the required human-operated features only. The implementation rows and the acceptance amendments form one backlog. Work item references from the repositories are inputs to it.

### Independent increments

* **D1 · More document formats.** After M1, add durable binary storage, verified upload, PDF text extraction, page evidence and explicit unsupported or encrypted-file outcomes. Test disconnect, corruption and object cleanup. Add OCR only where the corpus justifies it.
* **A1 · Measured agent stages.** After M2, compare the direct classifier with a shadow graph and inspect per-node time, cost and failure causes. Keep the direct path available. Promote only on measured benefit. This can ship before any repository automation.
* **A2 · Multi-output documents.** After M1, split one document into stable output roles with required cross-links, bounded fan-out and one completion barrier. Retry a single failed role without producing a second copy.
* **R1 · Remote publication.** After M3, support an explicitly enabled remote mirror with separate credentials, branch and tag verification, and a pending-publication state. Local Git remains sufficient for every main milestone.

## Proposed work items

These are planning keys. Allocate repository-local WI numbers through sdlc when accepted. Each row defines a reviewable outcome and a test. Dependencies refer to planning keys. Where an item spans several commits, keep tests and observability with the behavior they prove. No work item has been filed.

### Vector

| Key | Gate | Deliverable and acceptance | Depends on |
| --- | --- | --- | --- |
| V01 | M1 | Review queue ownership, admit the smallest deterministic core invocation and run a harmless domain follow-up through the actual queue. Confirm repository-independent targeting and per-definition failure codes | Existing queue |
| V02 | M1 | Implement submit, input fingerprint, durable original, intake-item schema, receipt and status. Parallel same-key writes converge. Different bytes conflict | None |
| V03 | M1 | Use explicit type, current schema and exact references. Persist record, provenance, required links and final item transition through the mutation service. Fail injection leaves no partial success | V01, V02 |
| V04 | M1 | Guard raw events, rediscover through linked item, resolve exact output version, record downstream disposition and consumer effect key. Demonstrate crash recovery and a late subscriber | V03 |
| V05 | M2 | Implement normalize, rule match, questions, holds, gap joining and scoped resume. Rejected and malformed input remain visible. No lease stays open on a wait | V04 |
| V06 | M2 | Integrate one structured classification, schema validation, runner policy, evidence and direct-run telemetry. Shadow against labeled cases. Keep deterministic fallback | V05, L01 only for updated llm |
| V07 | M2 | Resolve suggested links through declared predicates and human review. Reject policy violations. Enrich an existing output after a field gap without recreating it | V05 |
| V08 | M3 | Register source and baseline, validate identity, scan annotated tags on demand and report independent request and release status. Prove late tag detection and retag quarantine | None for reads, S01 for configured branch support |
| V09 | M3 | Add durable scheduled host definitions, capability and authority checks, jitter and startup catch-up. Repeated wakes converge to one release | V01, V08 |
| V10 | M3 | Validate release contracts, compute diff, prepare immutable store, preflight candidate out of process and show impact. Use fixtures without live executable imports | V08, D01 |
| V11 | M4 | Reproduce and repair unchanged schema eligibility, owner-version comparison and stale positive, negative and fallback caches against PostgreSQL. Reject real incompatible policy changes | None |
| V12 | M4 | Hand over activations at committed cursors. Fence old advances, preserve pause and disable intent, rediscover unclaimed targets and surface named failures | None |
| V13 | M4 | Build replaceable generations and cover every server entrance with admission and release accounting. Expose health during drain. Test a deliberately busy worker and durable operation | V01 |
| V14 | M4 | Add installation transaction composition, attempt history, prior snapshot, generation epoch, confirmation and restoration. Initially defer with live affected leases and refuse all migration steps | V10–V13 |
| V15 | M4 | Publish local confirmation signals, re-evaluate capability fixtures and resume bounded pages. Prove first-install rollback, upgrade recovery and no lost wake across namespaces | V05, V09, V14 |
| V16 | M5 | Add authorized host request filing, opaque marker, reconciliation, request status and rejection handling. Prove response-loss recovery and one filing for equivalent gaps | V05, V09, S02 |
| V17 | M5 | Connect release receipts to gaps, display completed-but-unreleased work and promote approved changes. Test end-to-end against an actual bound disposable repository | V15, V16, S03, S04, S07 for the installed subset |
| V18 | M6 | Reserve scope, scaffold, bind, set up and verify a repository, baseline and source. Recover at each operation boundary without overwriting unrelated content | V17, D02, S03 |
| V19 | M6 | Orchestrate dispatcher availability under one repository lease. Verify effective acceptance, distinguish missing worker from idle and drive first release through V15 | V18, S05, S09 |
| V20 | M7 | Add policy-controlled auto-promotion for verified declarative additions, limited autonomous provisioning, spend limits and pause controls. Refuse unapproved executable changes | V17, S06, V19 for new repositories |
| V21 | M7 | Reconcile orphaned operations, stalled definitions, holds and interrupted upgrades. Ship report-only findings before enabling bounded fixes. A synthetic consumer exposes a dead queue | V15, V16, V19 for dispatcher repair |
| V22 | M8 | Pin full generation dependencies and lease fencing. Route old attempts, reconcile restart ambiguity, measure retained memory and retire unused generations | V14 |
| V23 | M8 | Implement ordered code migrations, atomic effect ledger, write conflict checks, replayable historical functions and contraction fences. Test a namespace three releases behind | V14, D03 |
| V24 | M8 | Add inference and person steps, evidence, sample approval, stored proposal replay and unknown-outcome handling. Test loss before and after provider response storage | V23, V06, L02 |
| V25 | A1 | Add optional graph invocation adapter, authenticated inspection, event projection and shadow comparison behind the same proposal contract | V06, G01, G02, L02 |
| V26 | D1 | Add content-addressed originals, extraction, page spans, media limits and collection of abandoned upload objects | V02 |
| V27 | A2 | Add stable role manifests and bounded continuation for multi-output documents with partial repair | V04 |
| V28 | R1 | Add mirror observation, separate publisher identity and remote visibility checks. Simulate a successful local release with failed remote transfer | V08, S04 |

### sdlc

| Key | Deliverable and acceptance | Depends on |
| --- | --- | --- |
| S01 | Add repository option `primaryBranch`, bootstrap and a single resolver. Update configuration schema, installer, hooks, dispatch, request allocation, rollback, integration and release. Exercise master-only, main-only, both, custom, rename and detached checkout. A misconfigured write changes no ref | None |
| S02 | Define an authorized external-request policy with effective acceptance on, validated request format, stable request ID and atomic duplicate refusal. Preserve all agent guard restrictions. Replay after an ambiguous commit returns the original WI | S01 |
| S03 | Provide binding-aware release profiles and a one-time audited bootstrap baseline. Generalize the checks planned by WI-0216 for the selected primary branch. Prove an empty module and an existing verified module both acquire valid baselines | S01, D01 |
| S04 | Generalize WI-0217 for a bound repository, final-tree gates, commit/tag publication and recoverable receipts. Human-driven initially. Test concurrent tip movement, preexisting tag, partial checkout sync and no implicit push | S03 |
| S05 | Define supported unattended dispatcher start, status, heartbeat, idle exit and ownership recovery. Expose effective acceptance and blocked cause. A second instance must decline the same repository | S01, S08 |
| S06 | Add a distinct policy-authorized release principal for eligible repositories. Give the operator preview, audit and pause. Prove a normal agent still cannot create releases and unapproved code remains blocked | S04, S09 |
| S07 | Package the reviewed changes as an installed bundle and document binding upgrade and rollback. Run contract tests from a fresh checkout without a development tree | Per adopted bundle subset |
| S08 | Protect shared orchestrator state mutations across processes. Use a scoped lock or compare-and-swap and reconcile interrupted writes. Start early and require before managed concurrent updates | Existing state library |
| S09 | Enforce separate agent and controller identities with scoped inputs, disposable execution, mediated output and denial tests. Attach to the existing sandbox phases | Existing launch and task-control design |

Ship S07 with each useful bundle increment. S03 and S04 are amendments to existing WI-0216 and WI-0217. S08 and S09 can start independently. Require S09 for unattended execution of repository code and automated publication. A human approval alone grants no executable sandbox capability. A local fixture tag can test observation before the general release commands ship. An actual automated deployment requires a trusted release produced through the approved process.

### llm and langgraph-exec

| Key | Repository | Deliverable and acceptance | Depends on |
| --- | --- | --- | --- |
| L01 | llm | Prepare versioned request, response and cancellation fixtures and a clear compatibility matrix. Include usage unavailable, structured success, invalid output, cancellation and tool-bearing results. Vector tests adapters against the fixtures without a provider | None |
| L02 | llm | Retain existing tagged run records. Add a typed content-free lifecycle observer, stable caller operation correlation, provider-attempt timing and explicit unknown outcome. Report provider lookup and idempotency capability truthfully. Test abort and a response lost before persistence | L01 |
| G01 | langgraph-exec | Replace the sibling-path dependency with a reproducible compatible llm artifact. Resolve removed schema imports and update schema resolution. Validate, inspect and execute a fixture from a clean install without a sibling checkout | L01 |
| G02 | langgraph-exec | Expose a single execution with streamed, redacted start, retry, route and terminal metadata plus typed final output. Propagate cancellation, node paths, nested invocation IDs and budgets. Test a timeout, parallel siblings, failed node and bounded repair without double invocation | G01 |
| G03 | langgraph-exec | Provide a canonical plan digest covering transitive imports, component versions and policy. Refuse altered helpers. Explain node and budget limits without invoking the provider | G01 |

G03 is required before a module-provided graph can leave shadow mode. Vector owns translation between response versions. Do not weaken a closed validator simply to accept unrecognized fields. Graph checkpoints remain optional until a measured stage requires finer recovery than retrying its enclosing Vector step.

### Domain template and pilot repositories

| Key | Deliverable and acceptance | Depends on |
| --- | --- | --- |
| D01 | Prepare a test module fixture and a standalone release-check profile in a reviewed tooling location. Use package version as authority. Validate added, modified, removed and undeclared changes and immutable history | None |
| D02 | Turn the fixture into a pinned blank template with guidelines, acceptance, schema tests and gating. Demonstrate new unique identity, zero copied requests and a governed first vocabulary change | D01, S01 |
| D03 | Supply expand, backfill and removal fixtures with one delayed namespace, a retained writer, conflicting edit, old import and correction release | D01 |

Keep the domain fixture in test assets or a separate pilot repository. Keep production vocabulary outside Vector core. Allocate real domain work items only after an owner and repository are known.

## Acceptance amendments by planning key

Read each row together with the scope and dependencies above. The WI references are repository-local and describe reuse or overlap. They do not automatically become prerequisites. Completed work supplies regression coverage. For open work, add only the missing consumer or measurement requirement to that item when it fits. The local evidence inventory records the full IDs, titles, refs and state. In the table, C means complete, A active, P planned and R request only.

| Item | Existing work and state | Additional acceptance evidence |
| --- | --- | --- |
| **V01** | vector C 0002 | Retain stale-entry and terminal-target regressions. Extract the pure claim decision. In PostgreSQL race claim, reconcile and expiry with a barrier, then reverse the contenders. Require zero lock cycles, duplicate live claims or skipped valid followers. Capture queue wait and lock-wait samples. |
| **V02** | No direct item found | On concurrent identical submits require one item, original and receipt, a stable response and zero partial writes. Change the payload with the same key and require conflict. Record accepted latency, bytes and operation ID. Use the existing mutation receipt lock. |
| **V03** | No direct item found | Predeclare sorted locks and recheck the full read set. Inject failure after every planned write and before commit. Require all or none of output, provenance, required edges, transition and receipt. Replay after a lost acknowledgement must return the same effect. |
| **V04** | vector C 0001, 0002 | Start the shared benchmark and acceptance fixture here. Verify zero premature claims, one completed downstream effect per eligible output and no lost late subscriber. Expire a worker between validation and commit. Its result must write nothing. Keep serial and contested raw results. |
| **V05** | sdlc C 0205 / A 0206 / P 0311 | Keep Vector questions independent of the sdlc inbox. Race two equivalent gaps, a late answer and a capability change. Assert one open membership per requirement, zero leases on waits and exactly one valid transition. |
| **V06** | llm C 0005, 0007, 0031, 0033, 0035, 0036, 0052 / A 0037, 0040, 0042 | Use a scripted provider and deterministic decision tests. Capture fit precision, abstention, wrong automatic decisions, token counts, latency and observed cost from the same labeled corpus. A cancelled or over-budget run has zero writes. Live evaluation is separate. |
| **V07** | llm C 0036 / A 0040 | Test endpoint deletion and cardinality changes between proposal and apply. Reject unauthorized edges, show accepted versus reviewed proposals, and preserve the original output across enrichment. |
| **V08** | sdlc C 0138, 0191, 0281, 0283 | Compare committed ref snapshots in a pure function. Check late annotation, same-commit retag, moved branch, missing tag and multiple sources. Repeated identical inputs produce one decision and no new release. Report scan lag. |
| **V09** | sdlc C 0191 | Give observation a read-only identity and independent capacity budget. Serialize source cursors. Coalesce 100 repeated wakes into one logical promotion and show another source progresses under load. Measure readiness lag and scan cost. |
| **V10** | sdlc R 0335 | Sandbox import and preflight with no production credentials, live DB, writable trusted root or general egress. Pin the full artifact. Prove unauthorized access is denied outside application hooks. Without enforcement permit static inspection only. |
| **V11** | No direct item found | Turn the uploaded stub-based report into real database regressions. Warm positive and negative caches and exercise writes after commit and rollback. Reject invalid writes and semantic policy changes with zero partial installations. Measure revalidation time by schema count. |
| **V12** | vector C 0002 | Inject a concurrent cursor advance across activation. Account for every sequence before, during and after the switch. Old generations cannot advance the new cursor. Preserve disabled, paused and failed states and expose lag plus error code. |
| **V13** | vector C 0002 | Measure ordinary and loaded drain, waiting depth, rejections, elapsed pause and retained memory. Force the configured drain deadline on every entry path. Require bounded admission, old generation still serving on defer and no leaked admission handles. |
| **V14** | No direct item found | At every phase kill the coordinator or lose the commit acknowledgement. Recover exactly one serving generation, matching every namespace. Hold all external candidate effects until confirmation. Test first install, upgrade and interrupted restoration. |
| **V15** | vector C 0002 | Extend V04 with two namespaces, a failed probe and a missed wake. No item resumes on failure. Confirm the next good release, redrive only covered items and compare resulting graph identities and consumer effects with a clean run. |
| **V16** | sdlc C 0103, 0125, 0150, 0183, 0232, 0234, 0235, 0248, 0265–0269 | Reuse approved filing and acceptance. Crash after request commit. Recover the same request and WI ID. Concurrent identical requests produce one commit. Reject a changed marker digest and never include raw evidence. |
| **V17** | vector C 0002 · sdlc C 0151, 0152, 0274, 0276, 0290 / P 0216, 0217 | Own the shared cross-repository acceptance run. Exercise reviewed work, merge, real local tag, failed upgrade, automatic restoration, corrective release, resumption and downstream effect. Save a single correlated, replayable run manifest. |
| **V18** | sdlc C 0278–0285, 0287–0290, 0299 / A 0257, 0337 / P 0244 | Provision with a scoped controller and verified bundle. Interrupt after each step. Require one identity, no unrelated writes, no copied secrets and stable receipt linkage after recovery. Validate two independent repository roots. |
| **V19** | sdlc C 0124, 0127, 0228, 0237, 0300, 0324 / A 0331 / P 0258 | Use the dispatcher contract from S05 and isolation from S09. Crash during launch and expire the lease. Exactly one live controller may commit, no stale child may mutate, and per-repository and host limits must hold. |
| **V20** | sdlc C 0239, 0272 / A 0168, 0315 / P 0313 / R 0335, 0336 · llm A 0042 | Test concurrent policy and budget reservations, signed or equivalently authorized receipts, expiry, pause and revocation. Require zero unauthorized promotions and no excess reservations. Missing enforcement keeps automation off for that scope. |
| **V21** | sdlc C 0239, 0324 / A 0168, 0175, 0315 / R 0314 · llm C 0035 / P 0043 | Reuse V04 and V17 evidence for a read-only health probe, then enable bounded repairs. Inject duplicate wake, poison item, stalled queue and absent worker. Measure detection time, restoration time, attempts and manual interventions. No blind repair loops. |
| **V22** | vector C 0002 | Exercise multiple leases through upgrade and restart under contention. Require zero cross-generation commits and visible handling of uncertain effects. Plot throughput, memory per retained generation, lease loss and saturation across worker counts. |
| **V23** | No direct item found | Race a page commit, concurrent edit, late old writer and removal request. Require zero lost edits, duplicate ledger applications or premature contraction. Measure throughput and ordinary queue latency with throttling enabled and disabled in a disposable fixture. |
| **V24** | llm C 0007, 0031, 0033, 0050 / A 0042 / P 0043, 0049 | Crash before send, after send and after durable proposal. Distinguish unknown provider outcome, stored proposal reuse and new evidence version. One applied mutation, zero unapproved duplicate calls and conserved budget reservations. |
| **V25** | llm C 0035, 0036, 0052 / A 0039, 0040 · langgraph-exec C 0001–0003, 0005, 0006 | Use the same inputs, grader and caps as V06. Compare quality, CPU, peak memory, wall time, call count and trace completeness. One execution per graph attempt. Stay in shadow if benefit or diagnostics are inconclusive. |
| **V26** | llm C 0045, 0046 | Use an isolated parser with resource ceilings and no network. Corrupt or oversized input yields a typed outcome. Kill during upload and collection. Preserve all referenced bytes and remove only expired orphans. Report bytes and extraction rate by format. |
| **V27** | vector C 0002 | Exceed the per-discovery fan-out bound, interrupt two pages and replay one role. Every required role has one output. Publish after all required roles link. Bound peak memory and continue unrelated work. |
| **V28** | sdlc C 0146 / P 0172, 0218 | Keep remote credentials outside the local observer. Simulate branch-only visibility, delayed tag and remote refusal. No promotion from partial or untrusted state. Local mode requires zero remote calls. |
| **S01** | sdlc C 0035, 0138, 0149, 0185, 0262, 0281, 0283 | Extract a pure primary-ref resolver and run one conformance matrix across all command paths. Assertions include zero changed refs on branch mismatch and the same canonical repository identity under linked worktrees. |
| **S02** | sdlc C 0041, 0103, 0150, 0183, 0232, 0234, 0235, 0248, 0265–0269 / A 0270 | Extend the existing authorized filing path with a digest-bound idempotency key. Test duplicate, conflicting-payload and ambiguous-commit cases. One WI per accepted intent. Existing agent denials remain effective. |
| **S03** | sdlc C 0256 / A 0159 / P 0216 | Extend WI-0216 for profiles and bootstrap. Test empty, existing, missing and divergent baseline chains with pure release decisions. No writes during checks. Verify the final-tree gate handoff. |
| **S04** | sdlc C 0256, 0276 / A 0159 / P 0217, 0218 | Extend WI-0217 with bound repositories and replayable release receipts. Race two publishers and inject checkout-sync failure. One valid ref pair or unchanged refs. Reconcile a committed pair without publishing again. |
| **S05** | sdlc C 0108, 0124, 0127, 0177, 0228, 0231, 0237, 0300, 0324 / A 0331 / P 0258 | Extend launch and existing lock recovery. Show leases, effective limits, progress and clean stop. Duplicate start, stale release and expired renewal must fail without affecting the current owner. No live descendant after forced stop. |
| **S06** | sdlc C 0272 / P 0216, 0217, 0319–0322 / R 0323, 0335 | Authorize only an isolated release controller on matching verified evidence. Reject stale gates, changed artifacts, revoked grants, unapproved changes and forged agent receipts. Preserve human release as a fallback. |
| **S07** | sdlc C 0062, 0087–0094, 0108, 0128, 0228, 0274, 0276, 0278–0290, 0299 / A 0330, 0331 / P 0244, 0313, 0319, 0327 / R 0317, 0318, 0325, 0329 | Extend existing consumer tests and throughput work. Run the same gate corpus from a clean bundle, retain full coverage and compare paired results. Keep a local evidence packet per adopted increment with independent installation and rollback instructions. |
| **S08** | sdlc C 0103, 0124, 0127, 0231, 0232, 0234, 0248, 0324 | Serialize item and pause state read-modify-write across processes. Cover delete, interrupted writer, contention, ownership turnover and bounded wait. Preserve both independent updates or return an explicit retryable conflict. No stale release or partial JSON. |
| **S09** | sdlc C 0126, 0133, 0284 / A 0168 / P 0271, 0320, 0321, 0327 / R 0335 · llm C 0045–0047 | Implement the agent and controller boundary in the existing sandbox plan. Test actual resource denials with hooks disabled. Prove separate identities, disposable workspaces, scoped artifact transfer, no inherited secrets, process-tree limits and revoked stale grants. |
| **L01** | llm C 0001, 0002, 0004, 0005, 0007, 0008, 0031, 0051, 0052 / P 0053 | Use the public testing export and extend WI-0053 with consumer fixtures. Validate pinned v1 and current v2 at the adapter boundary, including cancellation, additional tool fields and malformed output. No provider credentials or local sibling checkout. |
| **L02** | llm C 0005, 0007, 0031, 0033–0036 / A 0042 / P 0043, 0044, 0049 | Extend existing events and planned round records. Emit one correlated terminal outcome or explicit unknown, propagate remaining budget and abort, preserve missing cost, and forbid double charging parents and children. Test with synthetic secret canaries. |
| **G01** | llm C 0008, 0051, 0052 · langgraph-exec C 0001, 0002, 0005, 0006 | Repair the llm pin and schema imports. Install the packed graph tool in a clean root with no sibling. Compile, inspect and execute one scripted case. Validation and inspection make zero provider calls. |
| **G02** | llm C 0005, 0007 / P 0049 · langgraph-exec C 0003, 0005, 0006 | Extend the existing LangGraph path with redacted live events and a final result from one invocation. A timeout or abort leaves no orphan span, unbounded retry or duplicate provider call. Exercise parallel nodes and nested errors. |
| **G03** | llm C 0032 · langgraph-exec C 0002, 0003, 0005, 0006 | Hash normalized graph, providers, policies, schemas and transitive imports. Same inputs in two roots produce one digest. An altered helper changes it. Inspect budgets without executing code from unapproved sources. |
| **D01** | sdlc C 0290 / P 0216, 0244 | Provide synthetic minimal M1 fixtures and later a versioned pilot contract. Test valid addition, undeclared diff, edited step and incompatible removal. Keep separate authorization for executable changes. |
| **D02** | sdlc C 0263, 0264, 0267, 0278, 0281, 0287, 0288, 0290, 0299 / P 0244 | Build the blank template twice in independent roots. Confirm distinct binding identities, identical expected content digests after normalization, effective acceptance and no copied personal state. |
| **D03** | llm C 0052 | Pin old and new example forms with deterministic and uncertain transformations. Add a late import, paused namespace and concurrent edit. Establish expected graph and ledger counts independently of implementation. |

## How to manage delivery

The recommended first batch is V01–V04 and a minimal synthetic fixture. V08, V11, V12 and S08 are independent early engineering work. Start S09 before autonomous repository work. S01 and L01 can proceed without waiting for Vector. Do not delay the M1 demonstration on any of them. M3 gives a useful read-only operator view even if publication remains human-run. M4 delivers live promotion with conservative lease deferral. M8 removes that restriction for supported writers.

Each milestone requires a repeatable demo, a tested recovery path, visible failure status, a way to pause or fall back to the previous supported behavior and a short operator note. Measure human interventions per 100 accepted items, confirmed release latency, successful repairs, false automatic decisions and provider spend. A reduction in manual effort that increases silent errors fails the milestone. Automation initially runs in report-only mode, then for a named pilot, then across approved sources.

### Mapping earlier plans

| Earlier planning reference | Where it lands |
| --- | --- |
| Intake 07 P, Q1–Q3, I1–I2, I5 | V01–V07, with linking and consumer handoff brought into M1 |
| Q4, I3, R1–R2 | V08–V10 and V16–V17. Detection can ship independently of gap filing |
| R3–R4 and v2 S1–S7 | V11–V15. A restart is recovery. Retained leases follow in V22 |
| R5 and v2 S8–S11 | D01–D03, S01–S07, V18–V20 and V23–V24 |
| I4, v2 S12–S13 | Basic visibility at every gate, V15 and V21, fault injection with each milestone instead of a single final acceptance exercise |

### Assumptions still requiring product decisions

Default new repositories to master, prefer existing domain ownership, begin with local Git and a single server, request approval for new domains, trust expansion and semantic changes, and keep agentic graphs optional. The actual pilot domain, retention and privacy policy, allowed provider budget, service objectives and any remote publishing authority are unresolved. None blocks the synthetic M1 demonstration.

## Changes since the review

Written on 2026-12-17, the day of the commit that adopted this document. Where this section differs from the passages above, this section governs; the passages stay as the archive has them.

### The cited work items, read again on 2026-12-17

The review (document 12) read the work items of four repositories at the refs it names. The cited work items are the 131 work items named in `related` in the reconciliation of the archive: 98 of sdlc, 26 of llm, 5 of langgraph-exec and 2 of Vector. Their state at the review is the state in the inventory of the archive. Their state now is the state in the committed tree of the primary branch of each repository (`master`; `main` for langgraph-exec), read locally without a fetch: Vector `e3bf545`, sdlc `3f1419d6`, llm `79df789`, langgraph-exec `d4844b3`. A work item with a `work-item.json` has its `status`; one with only a request is `request`, or `withdrawn` when the request says so.

On this reading **26 of the 131 differ from the review**; they are listed below. The request that filed this adoption counted **25**, and a reading of the primary branches as of 13:49 EST (the planning commit of this adoption) gives 25. The 26th is sdlc WI-0270, `active` at the review and merged as `complete` at 13:57 EST the same day. Rereading on a later day can give another number.

| Repository | Work item | State at the review | State now |
| --- | --- | --- | --- |
| llm | WI-0037 | active | complete |
| llm | WI-0039 | active | complete |
| llm | WI-0040 | active | complete |
| llm | WI-0042 | active | complete |
| llm | WI-0043 | planned | complete |
| llm | WI-0044 | planned | active |
| llm | WI-0049 | planned | active |
| llm | WI-0053 | planned | complete |
| sdlc | WI-0270 | active | complete |
| sdlc | WI-0311 | planned | complete |
| sdlc | WI-0313 | planned | active |
| sdlc | WI-0314 | request | active |
| sdlc | WI-0315 | active | complete |
| sdlc | WI-0317 | request | planned |
| sdlc | WI-0318 | request | active |
| sdlc | WI-0319 | planned | active |
| sdlc | WI-0320 | planned | complete |
| sdlc | WI-0321 | planned | active |
| sdlc | WI-0322 | planned | active |
| sdlc | WI-0323 | request | active |
| sdlc | WI-0325 | request | active |
| sdlc | WI-0329 | request | planned |
| sdlc | WI-0330 | active | complete |
| sdlc | WI-0335 | request | planned |
| sdlc | WI-0336 | request | planned |
| sdlc | WI-0337 | active | complete |

In the review, `request` means request only, and `complete`, `active` and `planned` are the `status` of the `work-item.json`. The other 105 cited work items have the state the review recorded.

### Releases are automated and pushed by default

On 2026-12-17 the owner decided that releases are automated, and pushed to the Git remote, by default, with configurable checks that can block them. The owner's words, as sdlc WI-0343 records them: users should "configure their own release time checks that can block a release (this can later support human authorized releases only, but for now, let's automate by default)".

This decision replaces three passages of this document, which stay as they are above:

1. "Human-driven initially" in the S04 row of the table under "sdlc".
2. The order in which S09 must come before automated publication: the sentence "Require S09 for unattended execution of repository code and automated publication" below that table and the dependency of S06 on S09 in its row. S06 as filed does not depend on S09, and its request says that until S09 exists a release gate runs code an agent wrote under the user's own identity and credentials. The owner's decision names only the order before automated publication; this section records nothing about the other part of that sentence, unattended execution of repository code.
3. R1 as the only route to a remote. The decision replaces it: WI-0343 pushes each release to its Git remote by default. This section does not say what becomes of the remote mirror of R1 under "Independent increments" or of V28.

### S03, S04 and S06 as filed in sdlc

The three items are filed in sdlc, each with the line "Roadmap item <key> of Vector's intake roadmap":

| Planning key | Work item in sdlc | What the request says about releases and the push |
| --- | --- | --- |
| `S03` | WI-0340 | Release checks work in any bound repository, with release settings and a first baseline. Its scope limit is "No commit, tag or push (S04, S06)". It does not mention automation or the push, and leaves the commit, the tag and the push to S04 and S06. |
| `S04` | WI-0341 | Release creation works in any bound repository, with a receipt. "The command itself never pushes. Automatic release and push are S06." It does not say "Human-driven initially"; it says running the command by hand "stays possible" and that agents cannot run it. |
| `S06` | WI-0343 | Carries the decision in full: it releases automatically and pushes each release to its Git remote, on by default, with checks that can block it, and states that S09 is not a prerequisite. It depends on S03, S04, WI-0172 and WI-0218. |

### G01 also needs llm to install without sibling checkouts

G01 replaces the sibling-path dependency of langgraph-exec on llm so that it installs from a clean root. As the owner's request for this adoption states, that also needs llm itself to install without sibling checkouts: the `package.json` of llm on `master` has two `file:` dependencies, `"nodejs-common": "file:../nodejs-common"` and `"schema-validate": "file:../json-schema-authoring"`. langgraph-exec on `main` has one, `"llm": "file:../llm"`. G01 as listed above covers only the dependency of langgraph-exec on llm.

### Where D01 to D03 live

D01, D02 and D03 are filed in Vector, not in a separate repository: WI-0004 is "[intake D01] Add a test module and a standalone check of module releases", WI-0005 is "[intake D02] Provide a blank, versioned template for module repositories" and WI-0006 is "[intake D03] Add fixtures for adding, migrating and removing a record form". WI-0004 says that D01 is placed in Vector "because the roadmap names no repository and Vector defines the module format"; WI-0005 says that D02 is placed in Vector "unless the owner prefers a repository of its own"; WI-0006 extends the test module of D01.

### The planning keys and the work items filed for them

"No work item has been filed" in the introduction of "Proposed work items" is out of date: 42 of the 45 planning keys are filed, and G01, G02 and G03 are not. A Vector key is read from the title prefix `[intake <key>]` of its request, and a key of sdlc or llm from the line "Roadmap item <key>" of its request. The repository is the one the work item is filed in.

| Planning key | Repository | Work item |
| --- | --- | --- |
| `V01` | vector | WI-0007 |
| `V02` | vector | WI-0008 |
| `V03` | vector | WI-0009 |
| `V04` | vector | WI-0010 |
| `V05` | vector | WI-0011 |
| `V06` | vector | WI-0012 |
| `V07` | vector | WI-0013 |
| `V08` | vector | WI-0014 |
| `V09` | vector | WI-0015 |
| `V10` | vector | WI-0016 |
| `V11` | vector | WI-0017 |
| `V12` | vector | WI-0018 |
| `V13` | vector | WI-0019 |
| `V14` | vector | WI-0020 |
| `V15` | vector | WI-0021 |
| `V16` | vector | WI-0022 |
| `V17` | vector | WI-0023 |
| `V18` | vector | WI-0024 |
| `V19` | vector | WI-0025 |
| `V20` | vector | WI-0026 |
| `V21` | vector | WI-0027 |
| `V22` | vector | WI-0028 |
| `V23` | vector | WI-0029 |
| `V24` | vector | WI-0030 |
| `V25` | vector | WI-0031 |
| `V26` | vector | WI-0032 |
| `V27` | vector | WI-0033 |
| `V28` | vector | WI-0034 |
| `S01` | sdlc | WI-0338 |
| `S02` | sdlc | WI-0339 |
| `S03` | sdlc | WI-0340 |
| `S04` | sdlc | WI-0341 |
| `S05` | sdlc | WI-0342 |
| `S06` | sdlc | WI-0343 |
| `S07` | sdlc | WI-0344 |
| `S08` | sdlc | WI-0345 |
| `S09` | sdlc | WI-0346 |
| `L01` | llm | WI-0054 |
| `L02` | llm | WI-0055 |
| `G01` | langgraph-exec | not filed |
| `G02` | langgraph-exec | not filed |
| `G03` | langgraph-exec | not filed |
| `D01` | vector | WI-0004 |
| `D02` | vector | WI-0005 |
| `D03` | vector | WI-0006 |
