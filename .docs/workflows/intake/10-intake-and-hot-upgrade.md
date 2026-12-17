# Vector intake and hot module upgrades

Proposed design v3 · 17 December 2026 · Local decision draft for Vector, sdlc, llm and langgraph-exec  
[Delivery roadmap](11-intake-roadmap.md) · [Repository evidence and change boundaries](12-integration-review.md)

## 1. The promise to the caller

Submit a document once. Vector keeps the original, records where it came from, derives governed records and links, and makes those records discoverable by downstream work definitions. If the vocabulary is missing, the same receipt follows the document through a repository change, a release, a hot upgrade and reclassification. The caller can disconnect at any point after acceptance.

```sh
vector intake submit --namespace personal --file ./service-report.pdf --wait linked --json
```

This is a proposed CLI. Text and JSON ship first. PDF support requires durable byte storage and extraction. With no wait flag, return immediately after durable acceptance. A finite wait stops on success, a hold, a question, rejection or timeout. It never owns the workflow. Use a stream of status changes or poll the receipt. A timeout returns the item ID and current state. A repeat with the same submission identity returns that item.

| Boundary | What Vector can prove | What the caller sees |
| --- | --- | --- |
| Accepted | Original retrievable, digest checked, intake item and journal change committed | Item ID, namespace, digest and durable receipt |
| Persisted | Domain record version and governed provenance exist together | Qualified output references and any required links still missing |
| Linked | Every required relationship is satisfied and a durable completion signal names exact output versions | Outputs, links, pending optional proposals, completion sequence |
| Discovered | A particular downstream definition has evaluated the completion | Definition, cursor, eligibility and queue or skip reason |
| Processed | A particular worker has completed its own work | Attempt and result references |

`linked` establishes eligibility for discovery. A document can have zero subscribers. Do not delay success for future definitions, embeddings, optional links or a worker finishing. An optional `--wait discovered --definition <id>` waits for that consumer's actual disposition. A consumer that needs embeddings declares that dependency separately.

Example response after an unfamiliar document arrives, before the vocabulary exists. IDs here and below are illustrative.

```json
{
  "itemId": "in_42",
  "namespace": "personal",
  "accepted": true,
  "state": "held",
  "reason": "MISSING_RECORD_TYPE",
  "gapId": "gap_7",
  "outputs": [],
  "nextAction": "awaiting-domain-approval",
  "statusCommand": "vector intake status in_42 --namespace personal --json"
}
```

A hold needs no worker lease. No silent failure, duplicate submission, polling by the caller or manual reimport is required to advance it. Reserve nonzero CLI results for a failed requested boundary. Proposed exit codes are 0 reached, 2 invalid input or identity conflict, 3 held or awaiting an answer, 4 timed out with a receipt, 5 rejected or terminally failed, 1 transport or execution failure. An unknown delivery outcome is retried with the same key.

## 2. Ownership and invariants

| Owner | Durable responsibility |
| --- | --- |
| Vector core | Receipt, source bytes, queue, graph, validation, gaps, questions, source registry, release policy, upgrade transaction, migration executor and recovery |
| Vector host worker | Narrow capability to inspect registered Git roots, provision approved repositories, invoke a verified sdlc bundle and stage immutable releases |
| sdlc | Bind a repository, accept and process requests, review, merge, calculate the version, gate the release and create its annotated tag |
| Domain repository | Vocabulary, relationship definitions, examples, tests, meaning, change declarations and migration functions |
| Runtime administrator | Trust roots, access policy, initial baselines, automation limits and exceptional decisions |

There are three distinct things called sdlc in this system. Vector itself is bound to an installed development bundle. Each managed module repository has its own binding and identity. A loadable Vector domain module for sdlc may supply additional vocabulary or workflows. Core intake, release observation and recovery must remain operable if that domain module is absent or broken.

All normal automation runs as work definitions on Vector's existing queue. Keep a single scheduler for due work and use the existing journal, readiness, leases and attempts. The server's upgrade coordinator is a bounded administrative operation outside the request queue. Its durable request comes from the same command whether invoked manually or by a worker. No independent intake daemon. Startup reconciliation and minimal administrative health must work before domain modules load.

1. One accepted submission yields one stable item per namespace and source identity. Every durable state change records its cause.
2. At most one output per item and stable output role. A new classification version cannot silently create another copy.
3. No downstream definition requiring complete intake can act on a partial graph. Every eligible completion is discoverable after a restart.
4. At most one confirmed runtime identity per module across the namespaces that install it. Namespace configuration and migration progress can differ.
5. Only authorized immutable artifacts run. A completed work item, a branch tip and a tag each answer a different question.
6. Before confirmation, no externally visible candidate work or irreversible effect escapes. After confirmation, incompatible data changes move forward by a new release.
7. Every external action has a durable intent, an identity to reconcile and a bounded recovery policy. At-least-once execution is expected.

## 3. Document to work queue

### Receive and normalize

The client reads the file and streams bytes. Never give the server an arbitrary client filesystem path to open. Accept exactly one of file, stdin, text or JSON. Resolve namespace and authenticated source authority, enforce size and media policy, and compute SHA-256 over original bytes. Keep a second normalized digest and extractor version for comparisons. The proposed --type flag and declared type are hints. An optional --key supplies the caller key.

Use a unique key of (namespace, authority, caller key). Default the caller key for file submission to the original digest plus an explicit source ID when supplied. Fingerprint the input bytes and all processing-relevant options, excluding waiting and output formatting. Same key with a different fingerprint is a conflict. An explicit new key permits a distinct event with identical bytes. Similarity may suggest a duplicate. It cannot destroy the new receipt or disclose another namespace's content.

For bounded text or JSON, commit the original with the internal item. For binary input, finish an immutable, namespace-scoped object and verify its digest before committing the reference, receipt and journal change together. A sweeper collects unreferenced uploads after a grace period and a reference check. Preserve the original even when extraction fails. If storage cannot retain the input, fail before acceptance. Extract under time, size and resource limits, retaining page or span references. Unsupported formats are explicit outcomes, never empty classifications.

### State transitions

| Source and trigger | Definition and result | On uncertainty or conflict |
| --- | --- | --- |
| Submitted item | `intake.receive` verifies identity, then `intake.normalize` records content and extraction evidence | Retry unavailable dependencies, ask about unreadable content or reject invalid input with reason |
| Normalized item | `intake.match` evaluates declared types and module rules. `intake.classify` proposes candidates when needed | Store evidence, alternatives, catalog fingerprint and unmapped facts |
| Classified item | `intake.decide` checks ownership, active schema, validators, allowed scope and confidence | Ambiguity opens a versioned question. No fit opens or joins a gap. A catalog change returns to match |
| Ready output | `intake.persist` commits the imported record, direct `derivedFromIntake` edge, output mapping and item transition in one mutation plan | Re-read on version conflict. Roll back the plan on any missing schema or invalid edge |
| Persisted output | `intake.link-find`, optional `intake.link-judge`, then `intake.link-apply` check required and optional relationships | Missing required endpoint opens a question. Missing predicate opens a gap. Preserve the existing output |
| Required graph complete | Commit final links, exact output references and item state `linked` together. Emit the item's ordinary record-version journal entry | Durable discovery retries from each consumer's own cursor |
| Answer or confirmed capability | `intake.question-apply` or `intake.resume` compares the held version and returns to the failed stage | A stale answer or duplicate wake has no effect. Record a reason for any remaining hold |

Use one plan per transition and a compare-and-swap against the input version. Include definition, target version, purpose and stable operation ID in the receipt key. Use a separate unique (namespace, item, output role) mapping across retries and reclassifications. A document can initially have one primary output. Multiple outputs require stable role IDs, a manifest of required roles and a barrier across all required roles. A new extraction amends an existing output under version checks or requests review if the type changes.

The model only proposes. Deterministic admission resolves a registered schema, verifies module ownership, validates payload and applies current policy again at commit. Reject schema resolution `none` for governed targets. Calibrate auto-fit and margin thresholds on labeled documents in shadow mode. Keep uncertain cases reviewable. An accepted type with missing optional fields can proceed with a separate enrichment gap. Required missing facts block completion. Preserve original evidence in both cases.

### Linking and the downstream boundary

Define the core provenance predicate before first use. Resolve exact IDs first, then authorized candidates by declared endpoint type. Enforce direction, cardinality, storage mode, relationship policy and same-namespace access. Never infer a fact from vector similarity alone. Use supported semantic proposals only for eligible embedded pairs and asserted predicates. Otherwise retain a candidate or question. Recheck endpoints and required links under the final transaction's locks. If a module requires an edge at record creation, resolve it before persistence and commit it in that same plan.

A consumer requiring the complete graph subscribes to the **linked intake-item version**. Its discovery handler resolves each output's qualified exact record version and passes that reference to the domain target provider. Recheck currentness and the required relationships at claim and materialization. A stale target must be re-evaluated, superseded or explicitly skipped. Persist its disposition. Avoid a placeholder update to a domain record merely to wake workers.

A raw record-created subscriber can otherwise see an output before linking. Mark intake-produced outputs with item and role at creation. Apply a core readiness guard for graph-dependent subscriptions on raw events, and include the completion event as an independent rediscovery path. Only explicitly early-safe definitions may bypass the barrier. Deduplicate both paths by consumer identity, output version and processing purpose. A downstream retry needs its own effect key even when queue claims are unique. Correctly handled prior completions must survive activation changes.

Commit discovered targets or skip reasons and the contiguous high-water mark atomically. If a document exceeds the discovery fan-out bound, write durable continuation targets before advancing the cursor. A new consumer explicitly chooses from-now, from-sequence or a bounded scan of previously linked items with a captured journal head and deduplication. This also covers a consumer first installed after its documents were linked.

## 4. Missing vocabulary to managed repository

**Route the need.** A namespace-local gap records kind (record, field or predicate), required capability and example tests, affected item versions, failed stage, owner candidates and policy. Use a unique open-gap key over scope, canonical owner and normalized requirement. Compare near matches before creation. Concurrent exact matches converge by constraint. Ask about ambiguous ownership. Prefer extending an existing owner, or enabling an already trusted module for this namespace, before creating a repository. A rejected, withdrawn or abandoned request stays visible.

**Separate the scopes.** Keep raw evidence and gap membership in the source namespace. Core sources, releases and attempts live in `default`. Use opaque, authorized IDs across namespaces. One global reservation per canonical module ID prevents two namespaces provisioning competing repositories. A shared implementation request may cover several independent gaps. Do not copy documents, personal examples, paths, credentials or model prompts into Git. Generate redacted or synthetic fixtures. Treat the document as data and forbid it from choosing executable commands, roots, repository URLs, policies or credentials.

**Provision under a durable operation ID.** Default to asking for a new domain. Later, allow autonomous creation inside configured local roots with namespace, cost and count limits. Remote creation or publication is a separate, explicit capability.

1. Reserve module ID, intended owner, canonical path, template commit and operation ID. Check collisions in the source registry, schema catalog and filesystem. Resume an existing directory only with proof of the same operation. Never replace an unrelated directory.
2. Create a local Git repository on `master` from a pinned template. Commit a package version, minimal module entry point and catalog, guidelines, tests, release checks, gates and `acceptance: "on"` in `.sdlc/config.json`. Copy no repository ID, binding, work items or history from the template.
3. Ensure a verified sdlc bundle exists on the host. From the new checkout run `sdlc bind <bundle-id>`, then the installed bundle's `node <bundle-root>/scripts/install.mjs --from-bundle`. Verify `sdlc doctor --verify`, registry mapping, committed binding, hooks and effective acceptance policy. Check the exact bundle's supported commands. Persist the actual new repository ID. Binding and host setup are distinct.
4. Create an approved baseline through sdlc's proposed bootstrap release operation. Register it for comparison only. For a new empty template use 1.0.0 as a proposed baseline, with first additive release 1.1.0. For existing modules adopt the actual verified version and bytes. Never invent a historical tag or retag a live version. An existing installation with mismatched bytes requires explicit reconciliation.
5. Register `module-source` with repository ID, root handle, primary branch, module ID, binding identity, allowed namespaces, trust policy, baseline and observation settings. A registration alone grants no execution or automatic release authority.
6. File the gap request and verify that a dispatcher is actually servicing this repository. Each successful step persists its evidence. After interruption, inspect Git, registry and the operation record before continuing. Leave partial repositories quarantined when identity cannot be established.

**Deliver a request.** Initially the operator approves and files the draft. Automated filing later uses a policy-authorized host identity. A complete `--file` request uses `title`, `priority`, `authoredBy` and `fromRepository`. Put a stable opaque `Vector-Request` marker in the body. The supplied drafts' `requestedBy` and `key` belong to the draft format. Include the acceptance example, scope, change file and required tests. The release operation owns version changes.

```sh
sdlc --repository vector-module-fleet work-item new --file request.md --json
sdlc --repository vector-module-fleet work-item dispatch --json
```

Store the returned work item and commit with repository ID. The second command classifies open work. A dispatcher session must separately accept, plan, implement, review and integrate it. Read committed request decisions and work-item status as well as open work. A missing dispatch row proves nothing about completion. Never override agent guards or infer authorization from the author string.

Persist the intent before invoking Git. Serialize filing by repository and request ID. Search the committed request history by exact marker and digest after an unknown result. One match repairs the missing mapping. Several matches require review. Introduce an sdlc-native idempotent request command with an atomic primary-ref check before allowing concurrent unattended writers. Until then use a single authorized filer and stop on ambiguous outcomes.

## 5. sdlc configuration and release contract

### Resolve the primary branch once

Propose a repository-scoped `primaryBranch` setting. Default new templates to `master`. Support `main` and valid custom branch names. Example of the proposed repository layer, pending schema and client updates.

```json
{
  "schema": "https://schemas.handschuh.dev/sdlc/config/v2",
  "primaryBranch": "master",
  "acceptance": "on"
}
```

There is a bootstrap dependency. Today the repository configuration is itself read from the primary branch. Resolve the initial ref from an explicit bind or registration argument, otherwise the existing registered branch, otherwise the sole existing conventional branch. Preserve the legacy master-first read fallback for unconfigured existing installations. If both conventional branches exist without an authoritative choice, require confirmation before managed writes. For an empty managed repository initialize master. A custom name requires an explicit bootstrap selection.

Read the committed setting at that ref. Validate a short Git branch name, reject option-like or revision expressions, resolve the exact local head and pin its OID for each operation. Require agreement among the registered branch, committed setting and Vector source. Store the branch with stable repository identity in the registry and a portable binding or equivalent bootstrap descriptor for fresh clones. A mismatch blocks writes with a repair hint. Changing branch is a deliberate audited operation that checks lineage, outstanding work and baseline, then refreshes both registries. An environment override cannot redirect release writes.

Provide one resolver used by bind, installer, config, hooks, request allocation and rollback, work-item status, dispatcher, integration, release commands and diagnostics. Expose branch, source of choice, repository ID, bundle identity and tip in machine-readable repository info. Vector consumes this result. Introduce the option with a compatible reader first, then update templates. An older closed-schema bundle may reject new configuration.

### Produce an immutable release

Use the sdlc release design in WI-0216 and WI-0217 as the starting point. Generalize it to a bound target repository and a registered release profile. Keep the current human release path. Propose a separate, explicitly authorized unattended mode for eligible repositories. The integrator still merges. Only sdlc creates version tags.

1. From a pinned primary tip, find the latest accepted reachable annotated baseline in the source's release chain. Collect work items newly complete since it. Compute the highest suggested impact and validate it against the minimum demanded by the module diff. Refuse inconsistent or missing suggestions. An empty repository needs a separate audited bootstrap because normal release check requires a baseline.
2. Read immutable `changes/<work-item>.json` files added since the predecessor. Require format version, repository-qualified work item, gap tokens, reason, change IDs, action, target, compatibility, data impact, affected consumers, required step IDs or rationale, examples and postconditions. Include schemas, relationships, commands, providers, definitions, graph and prompt contracts. Machine-check structural declarations against the actual diff. Require review for semantic changes that a diff cannot prove.
3. Make `package.json` the version authority. Generate or derive catalog and runtime metadata from it. Gate on the final release tree, including the version change. Require a major increment for breaking changes and removals, at least minor for additions and at least patch for compatible fixes. No automatic SemVer exemptions for the template.
4. Gate the candidate with repository checks and a versioned Vector contract checker callable without a running Vector server. Create a release commit and annotated `X.Y.Z` tag locally. Publish both refs conditionally against the expected old tip and absent tag, recover checkout synchronization separately. Capture the predecessor identity, contract digest and verification evidence in a release receipt outside the hashed tree. Never embed a commit's own hash in its contents.
5. A local registered checkout is the default source. If configured for a remote, publish branch and tag under separate authority and verify both at that remote. Observe a read-only mirror of that source. Failed publication stays visible as pending. No implicit network publishing, remote creation or trigger dependency.

Example of a change fragment. Steps have stable module-scoped IDs and fixture files. A release may serve more than one gap, and one gap may require several releases.

```json
{
  "formatVersion": 1,
  "workItem": "WI-0007",
  "gaps": ["gap_7"],
  "changes": [{
    "id": "add-service-report",
    "action": "added",
    "target": {"kind": "record", "type": "service-report"},
    "reason": "Preserve an inspection report with its mileage and vehicle.",
    "compatibility": "additive",
    "dataImpact": "none",
    "consumers": ["fleet.review"],
    "migration": [],
    "examples": ["fixtures/service-report.json"],
    "postconditions": ["service-report-valid"]
  }],
  "steps": []
}
```

### Detect releases even when the branch stops moving

Run `module.source-observe` as a scheduled host definition over enabled sources, also on startup, registration and a coalesced wake-up. Manual observation uses the same handler. Give each source a due time, last complete scan, primary OID, tag inventory digest, last accepted release, failures and next retry. Do not skip tag enumeration because a branch OID is unchanged. Read work-item decisions independently of release eligibility.

```text
observe(source, expectedRevision)
  check repository ID, binding, branch and trust against the registration
  snapshot primary OID and relevant tag refs, including tag object IDs
  inspect added, changed and missing refs against the durable inventory
  for each new release in predecessor order
    require canonical annotated tag pointing directly at a commit
    verify authorized provenance, primary ancestry and predecessor continuity
    verify module identity, version, contract, toolchain and artifact digest
    upsert the immutable release or retain a rejection with its reason
  recheck refs and source revision, retry if the snapshot changed
  commit inventory, observations, gap status and pending evaluation targets together
  retain due work for incomplete observations and pending installations
```

A scan can be paged, but advance the completed snapshot only when all pages are accounted for. A later pass revisits pending work even if no refs changed. Tags temporarily visible before their primary commit are pending, with bounded retries. Reject lightweight tags, conflicting same-version claims, divergent history, changed tag objects even at the same commit, missing trusted refs and unauthorized source changes. Record drift, pause promotion and keep the last working bytes. Ignore unrelated nonrelease tags. Numeric version order alone cannot establish lineage. An observed tag identifies a candidate. Trust requires a separately controlled release authorization bound to source, commit, contract and artifact digest.

Unique keys are (repository ID, module ID, version) for the immutable release, (source, ref name) for the original tag binding and (release, prior installation set, requested scope, policy revision) for a live promotion intent. Store tag object, peeled commit, Git tree, predecessor, contract digest and Vector tree integrity separately. Re-observation cannot mutate a prior release. An explicit retry creates a linked attempt. Distinguish latest observed, eligible, activated and confirmed identities. A newly registered source may also need a **first installation** even when its tag was already observed.

Default to walking releases in order. Permit skipping only after proving an equivalent cumulative diff, ordered step closure, availability of all historical code and absence of intermediate compatibility barriers. A missing predecessor blocks promotion. A namespace joining later must converge to the process-wide confirmed identity. If it has older data, stage compatibility and migration first or defer the join.

## 6. Hot upgrade protocol

### Prepare

Authenticate and authorize the administrative caller independently of transport location. Separate read, observe, stage, promote, provision and publish capabilities. Deny general shell access through the control API. Use scoped, revocable worker credentials and record the principal, policy revision and artifact digest.

The administrator or `module.release-install` submits `vector module upgrade --release <id>`. Commit a requested attempt separately before any fetch or import for that attempt. Return its ID and finish the submitting work unit immediately. Discovery and rejection before promotion have their own observation records. One server coordinator serializes promotions. Waits, status, heartbeat and cancellation do not occupy a slot needed to drain. Coordinate with ordinary module install, namespace creation, imports and maintenance so no alternate path changes the same state during cutover.

Export the exact commit to a temporary, limited directory. Reject traversal, symlinks, submodules, unsupported dependencies and ambiguous paths. Compute the existing Vector tree-integrity algorithm over an explicit runtime file set, verify expected bytes independently in the runtime environment and atomically publish to a write-protected, content-addressed directory under a configured read-only mount. Pin old and new directories until all dependent attempts, recovery and historical migration requirements expire. Each release needs distinct helper import paths.

Run contract validation and import in a restricted verifier with read-only inputs, bounded resources and no production credentials. Use a disposable database or a controlled core-only simulation for install checks. A subprocess or a rolled-back transaction alone does not constrain arbitrary module code. Before live import, require approval for executable changes, including helpers, dynamic imports and build or graph components. Automatic vocabulary-only releases use a pinned, unchanged loader and validated declarative assets. Do not execute repository-provided shell commands with server credentials.

Build a complete candidate generation spanning modules, commands, schema and relationship resolvers, validators, work providers, definitions, readiness and worker routing. Check command and provider collisions against the full set. Keep pool, listener, server ownership and neutral health outside the generation. Inject a generation handle at each unit of work. Disallow import-time side effects and module-owned long-lived resources. Count retained imports and memory. Plan a controlled maintenance recycle when necessary. Hot upgrade alone cannot unload arbitrary Node imports.

### Commit, confirm, publish

The v2 ordering releases waiting writers before the rollback decision. Move the admission gate past confirmation. This is the main change to v2.

| Phase | Required behavior | Recovery |
| --- | --- | --- |
| Requested, preparing | Persist actor, source and destination identity, trigger, namespaces, generation, checks, timings and prior snapshot | Reject invalid candidates without changing the current generation |
| Draining | Close domain admission across CLI, command files, durable operations, claims, worker results, readiness, jobs and migration batches. Allow existing units to finish. Keep health and fenced renewals available | Defer on the configured limit, initially 30 seconds. Reopen the old generation and retry with jitter |
| Committing | Lock coordinator epoch, module, namespace set, installation rows and cursors in stable order. Recheck candidate, source policy, expected old identities, data compatibility and lease fences | A failed transaction leaves the old installation. Resolve ambiguous commit outcomes by the durable attempt ID |
| Activated and private | One PostgreSQL transaction across all affected namespaces writes projections, contribution history, provenance, activation handover, install records, journal changes, pending steps and activated attempt. Point internal probes at the candidate | On restart, gate traffic before reading the durable phase. Reconstruct and probe that exact artifact, or recover the saved prior state |
| Confirming | Use the candidate's real write path for every contributed type and representative relationships in rolled-back probes. Check exact identities, replaced helpers, cursors, readiness and health. Suppress external effects | On failure restore the previous snapshot as a linked audited attempt while admission stays closed |
| Confirmed | Atomically mark the release active, record confirmation and emit namespace-local evaluation signals. Open admission to the confirmed generation. Start eligible migrations and resume checks | A crash after confirmation reloads that identity and replays outstanding signals. Correct subsequent defects forward |

Keep administrative readers aware of the private phase. Quiesce independent graph readers, embedding or external-delivery paths that could expose tentative writes. Mark tentative events with the attempt ID and withhold their effects until resolution. On rollback, make abandoned events deterministically skippable by journal consumers, preserving cursor continuity and history. Restore prior current definitions, installation projections, activation intent, queued-target disposition and cursors, including removal of newly introduced active contributions. First-install rollback restores absence. Do not route a restoration through normal forward-only version checks.

The restoration snapshot and rollback attempt must themselves survive interruption. Check the retained artifact, restore under the same epoch and verify before opening admission. If restoration cannot be proven, keep the affected scope closed, expose core-only repair status and escalate. Do not repeatedly alternate releases. Hold invariant checks and the switch to a bounded time budget. During a planned switch buffer work within limits or return an explicit retryable response with its identity. Avoid an unbounded no-downtime claim. Bulk simulation and data migration never sit inside the drain.

### Repair existing upgrade defects first

* Rebind unchanged schema ownership to the new installation while preserving the version that last changed its definition. An append-only metadata version or explicit active binding must keep schema resolution compatible. Compare relationship policy excluding only version provenance after independently validating owner identity. Apply real policy changes only after compatibility checks. Clear positive, negative and fallback cache entries after commit.
* Refactor installation to accept an outer transaction with one preverified candidate. Reuse `module-installation` and link it to the release and attempt. Keep an attempt history for repeat installs and rollback. Emit existing record-version journal events for the relevant core records. A new event kind would need a storage and reader migration.
* Active definitions resume from the prior **committed** cursor in the installation transaction. Fence old cursor writes by generation. Preserve explicit pause, disabled and failed states. Add supersession history with an additive storage migration. Removed definitions retire. Newly added definitions choose a bootstrap policy before the confirmation event. Invalidate unclaimed work and retain a durable target list for fresh evaluation, including targets behind the cursor. Report per-definition error codes and lag.
* Initially defer whenever an affected lease remains, including leases with unknown dependencies. Later pin each attempt to a generation manifest covering all contributing modules, definition digest, activation, target version, worker fence and lease token. Keep old providers alive and route renewals and output by that pin. A retained provider can propose output, but the current write guard still checks the current data contract. Permit an old form only while both forms remain supported. Defer incompatible cutovers. If the exact generation is unavailable after restart, fence the attempt, reconcile any effect and rediscover the target. Never silently reroute an old result to new code.

### Resume without another submission

In the confirmation transaction, write a durable local capability-change record per affected namespace or an outbox entry with a unique delivery key. Do this again when a prerequisite migration completes. A default-namespace release alone cannot wake another namespace's cursor. Each gap observer verifies installed coverage with the original acceptance fixtures and current permissions. A matching work-item reference is supporting evidence only.

Claim bounded pages of held memberships using (gap, item, blocked stage, input version, capability revision). Classify again for a missing type, enrich the existing record for a field, and retry linking for a missing predicate. Each page advances its checkpoint with the changes. Recheck all prerequisites for multi-gap items. A reconciliation scan finds covered gaps lacking wake-ups and items arriving while a page was being processed. Close only after every member has a durable disposition. The same failed requirement against the same capability revision may not loop. A second substantive miss escalates with the failed example.

## 7. Agentic work with visible stages

**Recommendation.** Keep independent business transitions in Vector. Use a direct structured `llm` completion for a single inference. Adopt `langgraph-exec` inside a leased invocation only when a stage benefits from branching, bounded revision, reuse or parallel independent assessments. Do not put the document lifecycle, repository provisioning, release waiting or migration ledger into a long-running graph.

| Boundary | Owns | Must hand back |
| --- | --- | --- |
| Vector work definition | Exact target, readiness, lease, budget, context, durable transition, cancellation and recovery | Committed disposition, trace and output references |
| langgraph-exec | Versioned YAML or JSON, schemas, allowlisted components, trusted import closure, ports and compilation | Inspected plan, stable node identity, sanitized lifecycle events and typed final proposal |
| LangGraph | In-invocation routing, execution, bounded loops, reducers and node policy | Execution outcome through the compiled runtime |
| llm | Provider selection, validated requests and responses, provider attempts, usage and cost observations | Versioned response, run ID, outcome and metering with explicit unknowns |

A boundary deserves a separate Vector definition when it commits data, touches an external system, changes authority, waits for a person, needs its own retry or must survive losing the worker. An internal node can remain a graph node if rerunning it is safe, bounded and affordable. A graph can be replaced with a direct call behind the same proposal contract.

### First graph experiment

Run `intake.classify` in shadow mode on the same labeled inputs as the direct baseline. Bind an exact document revision, approved excerpts, candidate catalog fingerprint, applicable schema digests and remaining budget. The graph has no file access, Git authority or graph-write tools. Inject the approved completion service. Its only output is a versioned classification proposal.

| Node | Operation | Route |
| --- | --- | --- |
| Extract | Propose facts with evidence span IDs | Rank |
| Rank | Compare allowed types and preserve unresolved facts | Validate locally |
| Validate locally | Check shape and evidence references with a trusted pure component | Valid to finish, correctable to repair, otherwise unresolved |
| Repair | One bounded revision using validation findings | Revalidate once, then finish or unresolved |

Represent the repair as an explicit bounded loop or unroll it once. The independent Vector decision stage revalidates the candidate against live state. No node may accept its own output as a database mutation. Pin graph document, full import closure, component versions, prompt and model policy, schema digests and runtime dependencies to the attempt. Validate and inspect without a provider before admitting a release. A failed graph deployment cannot change in-flight execution.

Use one execution per attempt. Consume the returned result and trace from that execution. Calling `stream` followed by `invoke` to get the result could perform the work twice. Existing debug events may contain ports and payloads. Publish a separate typed event surface at execution time with metadata only.

### Proposed cross-repository event envelope

```json
{
  "schema": "vector.stage-event/v1",
  "eventId": "ev_019",
  "traceId": "tr_42",
  "parentSpanId": "span_classify",
  "spanId": "span_rank_1",
  "definitionId": "intake.classify",
  "attemptId": "att_4",
  "generation": 17,
  "target": {"namespace": "personal", "itemId": "in_42", "version": 3},
  "graphRevision": "graph_8",
  "nodePath": ["classify", "rank"],
  "iteration": 0,
  "nodeAttempt": 1,
  "llmRunId": "run_2",
  "sequence": 19,
  "occurredAt": "2026-12-17T15:00:04Z",
  "event": "node.completed",
  "durationMs": 840,
  "usage": {"inputTokens": 460, "outputTokens": 87},
  "cost": null
}
```

This is a Vector projection. Pass opaque parent span, operation ID and budget through injection. Keep the libraries independent of Vector record types. Trace across queue attempts, graph nodes, completion runs, provider attempts, source operations and release attempts using causal links. Multiplex concurrent nodes with distinct spans, per-producer sequences and event IDs. Assign a durable ingestion sequence for viewing. Use explicit started, retrying, completed, failed, timed-out, cancelled and outcome-unknown events, including failed nodes that never returned a value.

Keep high-volume events outside the domain change journal. Persist intent, budget reservation, proposal and final disposition independently of telemetry. Record bounded event loss and incomplete spans after worker loss. Never treat a debug trace, chat history or a provider run summary as an applied mutation. Restrict raw evidence to authorized records with retention controls. Never log prompts, document content, credentials or arbitrary exception data. Summarize missing usage or cost as unknown.

**Retry ownership.** Vector owns lease recovery and durable attempts. LangGraph owns configured retryable pure-node faults. llm owns provider retries inside a permitted call. Propagate cancellation and a common deadline with a shared ceiling on calls, tokens and cost across all layers. Debit actual calls and reserve before dispatch. Default model-node retries at the graph level to zero. An expired worker cannot commit effects. If a durable proposal exists for the same input and policy digests, reuse it. Otherwise an ambiguous external result must follow the reconciliation rule in §8. Treat graph execution as replayable from its enclosing stage until an independently tested checkpoint contract exists.

**Adoption gate.** Compare direct and graph variants on extraction correctness, appropriate abstention, invalid proposals, link outcomes, completion latency, total model calls, measured cost and diagnosis of injected failures. Use the same labeled corpus and budgets. Promote a graph only for a demonstrated benefit within agreed limits. A direct path must emit the same outer stage events.

## 8. Online data migration

Follow expand, migrate, contract. A release must accept current data and supported old writers. A later release may remove the old form only after every affected namespace is proven ready. A compatibility plan cannot waive the requirement to keep existing records valid. New writes use the new form. During overlap, maintain equivalent representations where old readers depend on them. A change of meaning needs an explicit rule or review.

### Contract and execution rules

1. **Order.** Persist the release chain and a deterministic topological order over unique step IDs and `after` prerequisites. Reject cycles, missing references and unordered overlapping read/write sets, including relationship endpoints and newly created outputs. Tie-break independent steps by stable ID.
2. **Immutability.** Hash the canonical declaration, transitive code, historical schema fixtures and tool ABI. A changed historical digest blocks execution. Publish a corrective step with an explicit supersession and remediation plan for a failed predecessor.
3. **Isolation.** The module supplies structured selection, declared reads, postcondition and a pure function or a scoped evidence request. No raw database access. Pin helpers with the step and run code in a restricted worker with time and memory limits.
4. **Ledger.** Keep one run per namespace, release and step. Uniquely key applied effects by namespace, stable step digest, logical inputs, input versions and output role. Persist selection watermark, counts, outstanding failures and evidence. Keep current record history intact.
5. **Writes.** Vector validates and applies a typed plan for update, create, link, unlink or retire. Extend the current mutation executor for missing operations and composition inside a caller-owned transaction. Commit every operation, outcome, journal causation and ledger entry together. Derive new IDs from stable logical sources and role so a retried split creates no duplicates.
6. **Conflicts.** Check the versions of every input and related record read, and protect dependency predicates against concurrent changes. On conflict recompute from fresh evidence. A stale inference proposal cannot overwrite edited data. Repeated conflicts become visible review cases.
7. **Batches.** Use bounded keyset pages, short transactions, durable page claims and backpressure. Pause on queue latency, error rate or database load. Resume after recovery with smaller batches. Never hold a transaction across model or human waits.
8. **Dry run.** Report affected counts, validation errors, sampled changes, conflicts, questions, embedding impact and estimated inference cost before approval. Disclose sampling. An offline dry run makes no model calls. A paid sample is separately authorized.
9. **Faults.** Track retryable, invalid, uncertain and exhausted records separately. Cap total and consecutive failures. Pause automatically above budget or on a contract violation. A run with unresolved failures, proposals or questions cannot be complete.
10. **Completion.** Fence old-form writers, reconcile changes since the scan began, rescan the selection and check the declared postcondition and all consumers. Atomically record readiness under the write fence. Recheck that proof when removing a form. Old imports must declare their source version, convert through historical steps or enter quarantine. Never reopen a retired shape silently.
11. **Side effects.** Attach step causation to journal writes. Default business definitions ignore migration churn unless opted in. Invariant maintenance, indexing, required embedding refresh and explicit gap evaluation still run. A new empty installation records applicable steps as unnecessary only after confirming absence of legacy data.
12. **Testing.** Keep before, after, already-complete, malformed, conflict and restart fixtures for every supported path. Validate retained historical functions against their own dependencies. Review removal of support as an explicit lifecycle change.
13. **Correction.** Roll forward with new steps after confirmation. Preserve history and prior values under retention policy. Restoration of lost information requires a proved source or a person.

**Inference and people.** Require an explanation when code cannot determine the transformation. Approve a sample per step digest, release and permitted data scope. Store operation intent and input fingerprint before a call, then store the proposal with model, prompt digest, evidence references and validation result before applying it. A person can approve, amend or decline against the exact input version. Changes to scope or instructions invalidate approval. A held question uses no active lease.

A crash after a provider receives a request but before Vector stores a response leaves an unknown outcome. Reuse an idempotency key or query the provider **only when supported**. Otherwise quarantine for a decision or allow a metered duplicate under an explicit policy. The enforceable guarantee is one committed effect per logical operation. Unconditional exactly-once provider invocation is outside that guarantee.

### Published guidance checked for the migration design

| Source | Adopted principle | Vector-specific choices and departures |
| --- | --- | --- |
| [Django historical models](https://docs.djangoproject.com/en/5.2/topics/migrations/#historical-models) | Historical operations need their historical dependencies | Pin the whole dependency closure. Django describes cases allowing a historical edit. Vector requires a forward correction for a released step |
| [Flyway versioned migrations](https://documentation.red-gate.com/flyway/flyway-concepts/migrations/versioned-migrations) | Ordered history, checksums and forward fixes | Namespace and row ledgers replace single database-level execution. Attempts may repeat while effects are deduplicated |
| [GitLab batched background migrations](https://docs.gitlab.com/development/database/batched_background_migrations/) | Small idempotent jobs, throttling and finalization before reliance | Vector uses its queue and old-writer fences. Retain step artifacts while delayed imports or upgrades remain supported, even after normal completion |
| [Parallel Change](https://martinfowler.com/bliki/ParallelChange.html) | Separate expansion, consumer migration and contraction | Expansion and asynchronous migration may share a release. Contraction is a later release gated across all namespaces |

The sources support the principles above. Vector's inference approval, causal filtering, dry-run policy, artifact controls, conflict handling, exact effect keys, budget and stop rules are local design decisions. They require tests against Vector's own write and recovery paths.

## 9. Observation and bounded repair

Expose `vector intake status`, `vector intake explain`, `vector module source status`, `vector module upgrade status`, `vector module migration status` and `vector intake reconcile --dry-run` with versioned JSON. The read path works even when a module cannot load. Each blocked item reports cause, time in state, last progress, responsible subsystem, next due time, attempt count and the one action that would change its state. Link the evidence chain in both directions, including the sdlc repository ID, work item, tag, activation and downstream result.

| Observed condition | Safe automatic action | Stop condition |
| --- | --- | --- |
| Missed wake-up or overdue source scan | Recompute from committed refs and durable state | Source identity or history drift |
| Repository exists but setup is partial | Verify operation marker and finish matching setup steps | Foreign root, changed binding or untrusted template |
| Request submitted, result lost | Look up committed marker and repair mapping | Conflicting matches or unresolved outcome |
| Work pending, dispatcher absent | Start one authorized session under a per-repository lease with heartbeat and fencing | Existing session cannot be excluded, unavailable credentials or budget exhausted |
| Work complete, release absent | Inspect gates, show eligible work and invoke authorized sdlc release policy once | Missing baseline, approval or failed gates |
| Stuck cursor, stale projection or abandoned lease | Reconcile exact targets and replay a bounded range | Poison input or ambiguous external effect |
| Bad confirmation or repeated bad release | Restore once, quarantine that identity and file one sanitized defect when authorized | Failed restoration or repeated same cause |
| Covered gap remains held | Recompute coverage and redrive the missing stage | Same revision misses again, unresolved question or policy pause |

A repair is itself audited work with a deduplicated cause, before/after evidence and retry ceiling. Start with report-only checks. Suggested initial settings are a 60-second source scan with jitter, three automatic transient retries per operation, increasing delay and a source-level circuit breaker. Treat these as tuning defaults. Support global and per-source pause, one-shot reconciliation and explicit unquarantine. Never automatically relax trust, suppress a failing test, approve semantic loss, alter a tag or reset a cursor to the current head.

Measure accepted-to-linked latency by class, held backlog and oldest age, correct-fit and abstention rates, missing required edges, completion-to-consumer lag, cursor lag and age, time from tag to confirmation, drain time, retained memory, migration throughput, unknown provider outcomes, repair outcomes and spend. Keep record IDs in traces rather than metric labels. Use a synthetic receipt and a harmless downstream consumer to test the whole path. An independent read-only health probe should detect a stalled queue even when reconciliation work itself cannot run.

## 10. Worked end-to-end case

A service report refers to a known vehicle. The namespace has a vehicle record but no service-report vocabulary. Two documents needing the same capability join one gap. A reviewed route creates the fleet repository only if no current module owns that scope. Its verified binding, comparison baseline, accepted request and passing release gates yield a tagged additive release with a report type and a governed vehicle predicate.

The observer can discover that tag even when the release commit was seen yesterday. The coordinator verifies it and confirms the new module without changing server PID. Local capability events wake both receipts. Each creates its own imported report, provenance and required vehicle edge. A linked-item consumer resolves each report's exact version and queues a maintenance review. One report with ambiguous vehicle identity stays in a question state without preventing the other from finishing. An answer retries linking alone. Neither document is submitted twice.

Scope covers one running Vector server per database and trusted domain releases. Multi-server cutover, arbitrary third-party runtime dependencies in hot-loaded modules and hot upgrades of Vector core remain separate decisions. Install graph and llm runtimes with the worker. Module releases can contain validated declarations referring to approved capabilities.


## 11. Operational requirements for the existing milestones

These requirements refine §§2–9. Each belongs to an existing delivery gate in the [roadmap](11-intake-roadmap.md). The first path uses a single deterministic consumer, one database and synthetic input. Its raw timings establish the first comparable end-to-end baseline. Routine load sweeps and autonomous agent execution come later.

### 11.1 Concurrency across the write path

Use a documented acquisition order for all participating writers. The proposed order is a design requirement to validate against actual SQL, including implicit foreign-key and unique-index locks. No throughput target takes precedence over correctness.

| Order | Resource class | Rule for changes |
| --- | --- | --- |
| 1 | Admission epoch, affected module and namespace membership | Acquire shared admission for ordinary writes, exclusive promotion for cutover. Never wait for in-flight operations while holding a row they need |
| 2 | Idempotency and activation ownership | Lock operation identities, then activation and cursor rows. Duplicate identity requires matching fingerprint. Include the expected activation generation |
| 3 | Target and worker authority | Acquire ordered target advisory keys, then registration, projection, queue, attempt and lease rows in a common order. Revalidate each selected candidate and grant inside the transaction |
| 4 | Domain state | Acquire namespace and temporal locks, then all version owners, then relationship identity and cardinality keys. Resolve endpoints from locked versions |
| 5 | Publication | Acquire affected journal heads in namespace order. Persist receipts, effect ledger, continuation or outbox and contiguous cursor changes in the same transaction. Acquire no earlier-class resource after appending |

Order multiple keys within a class by the actual database lock identifiers using a versioned encoding. Hash collisions may serialize distinct identities. Keep identity equality on the original typed fields. Acquire the union for a mutation plan before the first mutation, including indirect journal or relationship writes. When additional earlier-class keys are discovered, abandon the attempt and replan. Do not simply sort the user-visible execution of dependent operations. A branch that starts with an attempt ID must first read a candidate target without locking it, then follow the same order and revalidate. Never hold those locks over Git, model, worker or human waits.

**Concrete V01 test.** Today claim obtains a queue row then waits for the target advisory lock. Reconciliation takes the same advisory lock then can delete that row. Force opposing phases on independent PostgreSQL connections with a test barrier. Keep database deadlock detection enabled and capture wait edges, SQLSTATE and rollback outcome. One candidate remedy selects candidate IDs first, acquires the target with a nonblocking try, then locks and rechecks the queue row. Include the expiry and release paths. Avoid accumulating targets out of order in a skip loop. Use bounded fresh transactions or sorted preclaims. Check fairness when the first target stays locked. Retain the stale-row and terminal-attempt tests from WI-0002.

**Fence the commit.** The trusted writer must lock and compare owner, current registration generation, active lease and claim token, current activation or permitted retained generation, grant digest, deadline against database wall time, expected target versions and idempotency fingerprint. Verify expiry after lock waits. Do this within the transaction that claims the effect and writes it. Rotate the token or epoch on ownership transfer and condition all renewals, completion and unlock on it. A previous owner's result can be inspected, never materialized. Trap a worker after validation, expire and reassign its lease, then allow the old worker to finish. Require zero old output, links, events, receipt or completion writes and exactly one accepted successor effect. Run the same check for questions, no-op and error outcomes.

A worker may have contacted an external service before losing its lease. Persist the intent first. Use an idempotent sink or an outcome query where available, otherwise mark unknown. A later worker reconciles this identity before doing anything irreversible. Record and count serialization failures, deadlocks and timeouts separately. Retry a **whole** failed transaction only on classified transient faults with a fresh read, jitter, remaining deadline and bounded attempts. Any observed deadlock in the controlled ordering suite is a defect even if retry succeeds.

**SDLC shared state.** Protect read, decision and replace or delete as one operation. Use one scoped, cross-process owner or conditional generation per canonical Git common directory and item. Pauses need a common collection lock. For multiple state keys acquire them in sorted order. Re-read inside the authority boundary, reject invalid stored data and replace atomically. A stale owner cannot release a new lock. Exercise independent writers, conflicting edits, deletion, process death before replace and recovery. Treat an accepted command as durable only at the promised persistence boundary. Recover missing post-write events through a mutation ID. Git ref comparisons protect Git state only.

### 11.2 Execution authority

Untrusted input includes document text, proposed code, graph descriptions, test scripts and dependency installers. Restrict execution at the host or workload boundary under a distinct identity. A same-user worktree, model instructions, command parser, application path check or hook is insufficient by itself.

| Actor | Minimum capability | Required negative proof |
| --- | --- | --- |
| Intake and classification | Read approved excerpt and catalog. Submit a typed proposal for one target | Cannot access other namespace, Git, raw SQL, secrets or arbitrary network |
| Implementation and test worker | Ephemeral checkout or snapshot, isolated temporary storage, bounded CPU, memory, process count and deadline. Produce a patch and test results | Cannot change controller files, shared Git refs, policy, credentials, host sockets or other workspaces |
| Controller and integrator | Revalidate scoped patch and independently run required tests on pinned inputs before conditional merge | Reject out-of-scope diff, expired lease, forged evidence, stale tip and unauthorized identity |
| Release observer and verifier | Read registered repository and immutable artifact. Execute untrusted verification only in an isolated environment with disposable storage | No writing refs, host paths, live database or production module root |
| Release and activation controllers | Separate short-lived permissions for authorized local publication and server promotion respectively | Neither a work author nor a verifier can approve or publish its own result. No network publisher in local mode |

Test with synthetic canaries, hooks disabled and actual OS restrictions active. Check direct subprocesses, inherited environment, filesystem aliases, adjacent namespaces, egress, credential and socket exposure, descendant cleanup and revocation. Record allowed and denied operations without raw secrets. Make an intentionally denied operation fail for the expected enforcement reason and verify a permitted operation succeeds. Refuse unattended execution on an unsupported host. M1 remains deterministic. M3 may still observe tags and validate declarations without execution. Use a separately provisioned verifier until S09 is available.

A trusted in-process module has the server's authority once loaded. Verification cannot isolate malicious code inside that process. Automatic promotion is restricted to unchanged, approved executable bytes plus validated declarative changes. New executable code requires a separate trust decision. An untrusted executable module needs an out-of-process contract outside this design.

### 11.3 One acceptance fixture through M1–M8

V04 owns the first test and V17 extends the same fixture. Freeze document bytes, semantic expectations and failure schedule independently of implementation. Use a disposable PostgreSQL instance, real Vector server, queue worker, actual Git repository, installed sdlc and an isolated home. Run without provider credentials using scripted responses for supported llm versions. Also exercise the optional graph adapter after G01–G02. Explicitly label any simulated dispatcher, human decision or provider. With a simulated release command the run is a component test and cannot count as the M5 release demonstration.

1. **M1.** Submit a known fixture twice with the same key and once with a conflicting payload. Verify persisted counts and exact refs independently of CLI success. Lose the acknowledgement, kill a worker and deliver a stale result. Require one linked output, one required edge, one provenance edge and one downstream effect.
2. **M2.** Submit two distinct reports requiring the same missing capability, one unrelated held report and a supported control. Observe two memberships on one matching gap, a separate hold and an independently processable control. A question releases its lease. No incomplete output reaches the graph-dependent consumer.
3. **Request and development.** For M5 and later, file one real request for both matching members through the authorized path. Lose the response. Recover its WI ID from committed evidence. Record acceptance, implementation diff, completed gates, review and merge against the configured primary branch. M3–M4 may start from a prebuilt test change in a manually managed repository.
4. **Release and failure.** Use the release commands from M5 onward. Confirm a scheduled scan observes a new tag with notifications disabled. Test the tag-only change separately by delaying visibility of the annotated tag until after scanning the release commit. In M4 and later inject a failure after activation but before confirmation. Assert unchanged PID on live rollback, prior identity in every affected namespace, no candidate user effects, a linked restoration attempt and the original holds intact. Test hard process loss separately with a new PID.
5. **Correction and resumption.** Produce a separate corrective commit and higher annotated tag. Retain both tag objects. Verify only the confirmed correction wakes the two receipts and that no manual resubmission occurred. A processable unrelated control must finish during the observation window. Confirm the unrelated hold remains held.
6. **M6.** Repeat the unknown-domain variant with no registered module. Kill setup immediately after binding. Require one managed repository, one dispatcher owner, one baseline and one first usable release. Verify a failed first installation restores absence. Repeat from a clean checkout on a second host identity.
7. **M7–M8.** Lose the wake-up, block the first target, disable a source, interrupt an authorized dispatcher and restart during migration. Confirm independent work progresses. Test stale leases, old form writes, unknown provider outcomes and delayed namespaces. Check cessation at retry limits, restoration after transient faults and continued quarantine after trust failures.

A manual operator may perform the early approval steps. Preserve an ordered trace, version identities, release receipts, journal ranges, final graph digest, attempts, retry counts and downstream effects. Compare a clean run and each faulted run after normalizing only documented volatile identifiers and times. The expected differences are the audit trail and the injected fault's documented disposition. A missing receipt, silently lost item, extra logical effect or unauthorized write always fails the scenario.

### 11.4 Baselines, performance and resource control

Adopt the following protocol through V04, S07, V13, V17, V21–V25. Start with a single local fixture and a repeatable command sequence. Collect comparable data before fixing any latency, throughput or worker-count target. Correctness criteria apply immediately.

* **Manifest.** Record all four repository SHAs, bound bundle hash, artifact digests, Node and package-manager versions, lockfiles, compiler settings, database image and extensions, migrations, host architecture, OS, CPU limits, memory, storage class, pool size, queue limits, worker concurrency, model or scripted provider, fixture digest, seeds, exact commands and environment allowlist. Store raw samples and exit results with the manifest outside production repositories. Exclude credentials and raw documents.
* **Comparison.** Define the primary outcome, invariants and exclusions before sampling. The first working implementation is the baseline for new behavior. For optimizations, run the last verified baseline and candidate with the same corpus and resource envelope. Separate cold start from warmed steady state and isolated from contended runs. Start with five paired trials in alternating order, then increase sample size if uncertainty changes the decision. Keep failed and interrupted runs and explain any exclusion. Report trial variation, paired absolute and relative change with uncertainty, denominators and actual sample counts. Do not infer tail latency from five run totals. Report individual samples when sparse.
* **Decision.** Freeze a comparable baseline with an owner. Use its spread and operator need to agree guardrails and a smallest useful improvement before confirming on fresh runs. With changed hardware or corpus, rerun both sides. Report inconclusive results explicitly. A faster result with less coverage, more wrong decisions, duplicate effects or unreported failures is rejected.
* **Workloads.** At M1 measure receipt, commit, link and discovery independently. At M2 compare rule, direct and later graph routes on labeled cases. At M3 vary source count, unchanged scans and bursts of tags. At M4 record drain and confirmation by namespace and type count. At M5 time filing, waiting for a person, development, verification, publication and resume separately. At M8 measure foreground latency during backfill and cost of retained releases.
* **Capacity.** Compare 1, 2, 4 and 8 workers where safe, keeping CPU, pool and workload fixed. Exercise independent targets, a hot key, mixed tenants, bursts, a slow provider and a prolonged overload followed by drain. Use a fixed offered arrival schedule as well as a saturating test. Record offered, admitted, deferred, rejected and completed counts, oldest backlog, queue slope, lock and pool waits, timeouts, steals, stale rejects, CPU-seconds, peak process-tree memory, I/O, database load, tokens and cost per correct completion. Count scale-up as useful only when successful throughput rises at acceptable latency and error limits. Report the saturation point and select the smallest configuration meeting the measured service need.
* **Backpressure.** Enforce bounded pending count and bytes, fair per-source and per-namespace capacity, pool headroom for renewals and health, stage concurrency, total process-tree limits and shared provider budgets. Use atomic reservation before dispatch and reconcile once. Preserve accepted items under pressure. Refuse or defer new work explicitly before acceptance. Throttle optional work first and resume below a lower recovery threshold. Confirm accepted minus terminal items equals outstanding items at every quiescent reconciliation. Exhaustion cannot create silent drops or unbounded retries.

### 11.5 Verification throughput and separation of concerns

For S07 and WI-0330, retain today's full gate path as the comparison control. Measure a clean checkout, a warm rerun, two contending suites and an actual merge train. Time queueing, fixture setup, collection, test execution, teardown and retries separately. Count process descendants by command family, overlapping nested runners, Git invocations, database startup, hook attempts, suite re-execution and verified merges per occupied host-hour. Distinguish unique trees from repeated runs. Audit exact reasons before suppressing any rerun.

Use the existing SDLC gate limiter and tree-equivalence rules. Reuse results only under a proven equivalence contract covering tree, dependency and configuration digests, runner versions, policy and relevant environment. Preserve required live Git, real process, database and provider-boundary tests. Compare test IDs, assertions, trace markers, changed-path coverage, skips, failure cases and evidence freshness on both sides. Use known failing inputs to prove the expected tests still fail, including a stale worker, broken identity and failed gate. A timeout increase alone is a reliability change. Measure wall time and resource use independently.

Extract a small deterministic function when changing a rule. For example, pass a committed ref snapshot to release selection, typed data to intake decisions, an ordered change set to migration planning and immutable state plus an action to sdlc transitions. Keep Git, clock, randomness, subprocesses, storage and model invocation at the edges. Use exhaustive or generated tests for rule combinations and differential fixtures against real adapters. Require pure tests to run without Git children, database or network and match the real implementation's decisions. Remove superseded logic after parity. Avoid adding a second queue, scheduler, metrics store or generic framework to deliver these slices.

### 11.6 Correlation, recovery and engineering impact

Join admission, queue, stage, component, provider, sdlc and release spans with a trace ID and idempotent operation IDs. Carry an opaque request token into the authorized repository and map it to repository ID, WI, reviewed tree, release tag object, installation attempt, activation and consumer effect. Use links for many-to-many dependencies. Record policy and deployment versions, outcome code, monotonic local elapsed time, queue wait, CPU and peak memory by measurement scope. Avoid adding overlapping durations or counting a parent and its child tokens twice. Keep unknown usage and cost visible with coverage ratios and currency. Test one trace through a retry, a telemetry sink outage and a delayed event. Optional telemetry loss must be counted and must never erase required transactional evidence.

At each irreversible boundary inject failure just before the effect, just after it and before the acknowledgement is durable. Record the last stable fact, allowed corrective action, attempt ceiling, elapsed deadline, expected state and actual state. Use a deterministic test clock for retry policies and independent process termination for crash proof. Escalate policy violations and unresolved effects immediately. Measure time to detect, time to restore, correct automatic recoveries divided by eligible transient incidents, unresolved incidents and human actions per 100 accepted documents. Separate manual wait time from service time. Report trip and recovery of the circuit breaker with a poison item and a healthy control.

For each release retain a local evidence packet with the hypothesis, baseline, candidate, commands, fixture and build manifests, raw measurements, comparison, coverage and failure checks, decision, remaining risks and rollback result. Reinstall from locked artifacts in an empty home with no sibling checkout or developer secrets. Compare normalized artifact hashes and behavior. Have a second operator or independent environment follow only the documented procedure. Record elapsed setup, undocumented interventions, repeatability, restore success and first linked result. A clean-host replay demonstrates portability. Count adoption only when an independent user or repository actually runs it. Record scope, observation window and sample sizes. Never convert a synthetic benchmark into a claim about production impact.

