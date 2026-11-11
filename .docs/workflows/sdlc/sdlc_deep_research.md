# Deep Research Report: Graph Topologies for an Agentic Software-Development Knowledge Graph

**Target system:** vector CLI  
**Date:** 2026-07-26  
**Research basis:** User-supplied research specification plus standards, primary research, and official technical documentation  
**Overall confidence:** **High-moderate (0.84)** for the architectural direction; **moderate (0.68)** for the proposed performance thresholds until benchmarked against the actual vector CLI implementation

---

## Evidence labels used in this report

- **[E] Established:** supported directly by a standard, official specification, or peer-reviewed research.
- **[P] Industry pattern:** documented practice in mature technical systems, but not necessarily a formal standard.
- **[I] Architectural inference:** a conclusion derived from the evidence and the stated vector CLI requirements.
- **[R] Recommendation:** a design choice proposed specifically for the vector CLI.
- **[V] Validation assumption:** a hypothesis or threshold that must be tested empirically.

Source identifiers such as **[S7]** refer to the bibliography at the end of the report.

---

# 1. Executive summary

## 1.1 Decision

**[R] The vector CLI should use a layered, bitemporal, hybrid state-and-event property graph whose canonical truth consists of:**

1. **Stable logical entities** identified by namespace-qualified `logicalId` values.
2. **Immutable record versions** identified independently from logical entities.
3. **Versioned relationship assertions** for any relationship whose provenance, confidence, evidence, temporal scope, endpoint version, or inheritance history matters.
4. **Immutable activity and evidence records** for test runs, reviews, builds, deployments, observations, and other executions.
5. **External Git references and selectively projected Git objects**, with Git remaining authoritative for repository content and ancestry.
6. **Materialized current-state edges** for fast navigation, derived only from canonical active assertions rather than independently authored.
7. **Derived views** for hierarchies, task trees, causal explanations, impact analysis, historical snapshots, traceability matrices, and agent context bundles.

This design ranks **88.8/100** under the weighted framework in the research brief. The best alpha design—a simpler artifact-centered typed property graph with the same logical/version identity split and selective assertion records—ranks **85.4/100** and should be the first implementation.

## 1.2 Why this topology wins

The target problem is not only a graph-navigation problem. It combines four different truth models:

- **Conceptual state:** what a requirement, decision, task, or artifact currently means.
- **Historical state:** what a particular version meant at a particular valid time and what the system knew at a particular transaction time.
- **Execution evidence:** what actually ran, against which code/configuration/environment, and what outcome was observed.
- **External source authority:** what Git, CI, issue trackers, package registries, or code indexes say about their own objects.

No single simple topology handles all four well. A rooted hierarchy navigates easily but loses multi-parent causality and history. A pure event log reconstructs history but is expensive to query and difficult for agents to browse. A direct-edge property graph is practical but cannot safely preserve evidence-bearing or version-sensitive relationships without qualifying those relationships. RDF/PROV offers strong interoperability and provenance concepts, but full ontology machinery is not required for an initial vector CLI implementation. Git provides an immutable content-addressed commit DAG, but branches, requirements, decisions, test semantics, and causal rationale do not fit naturally inside Git’s object model.

W3C PROV provides two especially relevant precedents: a general entity can be separated from more specific time- or context-bound specializations, and a simple binary influence can be supplemented by an addressable qualified influence carrying additional information [S7]. RDF 1.2 likewise treats graph snapshots as atemporal and recognizes that a relationship may hold at one time and not another [S10]. These standards do not dictate the vector CLI storage engine, but they strongly support the logical-entity/immutable-version/qualified-assertion separation.

## 1.3 Non-negotiable architectural choices

1. **Store both logical and resolved version endpoints.** A relationship assertion should identify `sourceLogicalId` and `targetLogicalId` for navigation, while also recording the exact `sourceVersionId` and `targetVersionId` to which the assertion applied.
2. **Never blindly copy every incident relationship when a record is versioned.** Every relationship type must declare a carry-forward policy: `always`, `untilInvalidated`, `revalidate`, `recompute`, or `never`.
3. **Never carry execution evidence forward.** A passing result against requirement version 3 and commit `C` remains evidence for that scoped claim; it is not automatically evidence for requirement version 4 or commit `D`.
4. **Use bitemporal intervals where retrospective corrections matter.** `validTime` answers when a claim applied in the engineering world; `transactionTime` answers when the vector CLI recorded or believed it.
5. **Keep Git authoritative.** Persist only the Git information needed to bind knowledge records and evidence to immutable code states; expand Git history lazily or cache it as a projection.
6. **Treat branches as mutable references, not immutable historical anchors.** Record timestamped observations of branch heads when traceability needs them.
7. **Use explicit predicates plus broad categories.** `validates`, `implements`, `justifiedBy`, and `executedAgainst` should be schema-controlled first-class predicates grouped into categories, not opaque metadata on a generic `relatedTo` edge.
8. **Generate inverse edges by default.** Materialize only performance-critical inverses, and derive them from the same canonical assertion.
9. **Do not embed the live neighborhood into canonical record embeddings.** Store relationship-aware retrieval summaries as disposable derived documents so graph changes cannot silently turn stale embeddings into a false source of truth.
10. **Bound all agent graph expansion.** Use temporal scope, namespace policy, edge-type weights, confidence, depth decay, node budgets, and logical-ID deduplication.

## 1.4 Category winners

| Decision category | Best topology | Reason |
|---|---|---|
| Overall | Layered bitemporal hybrid state/event graph with versioned assertions | Best balance of causal truth, historical precision, retrieval quality, and extensibility |
| Initial alpha | Artifact-centered typed property graph with dual identity and selective assertions | Captures most value with lower write and query complexity |
| Long-term scale | Layered hybrid with separate current and historical stores/projections | Current-state access remains fast while history grows independently |
| Historical reconstruction | Event-sourced provenance ledger with bitemporal projections | Immutable event order and replay offer the strongest audit semantics |
| Agent context retrieval | Artifact-centered current graph backed by qualified assertions and derived context views | Agents usually begin with a file, task, requirement, or commit and need bounded expansion |
| Cross-repository traceability | Federated namespace layer within the hybrid model | Explicit cross-namespace assertions avoid duplication while preserving authorization boundaries |
| Cross-organization semantic interoperability | RDF/PROV/SHACL export profile | Strongest common vocabulary and validation model, though not the preferred alpha storage model |

## 1.5 Principal tradeoffs

The recommended topology pays for correctness with additional records and lifecycle rules. It requires:

- relationship-type definitions;
- assertion validity and supersession handling;
- materialized-view consistency;
- explicit code snapshot records for dirty or multi-repository executions;
- query APIs that understand current, historical, and recorded-at scopes;
- validation of carry-forward decisions.

Those costs are justified because relationship maintenance is already a first-class requirement. The cheaper alternatives merely defer the cost until stale or ambiguous edges have accumulated, at which point repair is harder and agents may act on incorrect context.

---

# 2. Restatement of the problem and constraints

The vector CLI already supplies the primitives needed to become an agentic software-development knowledge graph: stable logical IDs, immutable versions and lineage, custom types with JSON Schema, relationship categories, embeddings, graph traversal, namespaces, structured content, and metadata. The target workflow must connect originating requests, requirements, decisions, implementation work, code artifacts, commits, tests, reviews, evidence, and consequences.

The graph must answer three classes of questions simultaneously:

1. **Navigation:** “What requirements belong to this feature?” “What tests validate this requirement?”
2. **Explanation and impact:** “Why am I changing this?” “What could break?” “What causal chain led from request to deployed code?”
3. **Historical truth:** “What code existed when this test ran?” “What did the system believe at that time?” “Which relationship applied to version 3 but not version 7?”

The graph must also work across repositories, applications, shared libraries, services, and workspaces without returning an unbounded neighborhood to an agent.

Requirements-traceability research has long distinguished links to the origins of requirements from links to downstream implementation artifacts. The seminal Gotel and Finkelstein study found that inadequate pre-specification traceability was a major source of traceability problems [S2]. A later mapping study found that change management is the most frequently supported maintenance activity, while establishing and maintaining trace links remains the principal cost [S3]. This means the vector CLI cannot optimize only for requirement-to-code links; it must also retain source requests, decisions, participants, evidence, and revisions.

## 2.1 Assumptions

- The vector CLI can store arbitrary typed records and immutable versions.
- Relationships can either carry metadata or be represented as records; if current relationship storage is less capable, assertion records can be implemented using ordinary versioned records.
- Exact transactional behavior of the vector CLI is not specified. The report therefore describes required atomicity semantically and leaves the physical transaction mechanism open.
- Git repositories and CI systems remain independently queryable; the knowledge graph is not required to become a Git object store.
- “Causal” means an explicitly asserted engineering influence or reason, not automatically inferred philosophical or statistical causation.
- A single Git commit does not define the state of every repository in a multi-repository system. Cross-repository historical reconstruction requires a workspace, release, deployment, or execution manifest containing one immutable revision per participating repository.

## 2.2 Non-goals

- Ingesting every Git commit, file, symbol, log line, package object, or CI environment by default.
- Replacing Git, CI, issue trackers, test frameworks, or code-intelligence indexes.
- Treating semantic similarity as proof of an explicit relationship.
- Automatically resolving conflicting requirements or decisions without preserving their scope and evidence.
- Introducing full OWL reasoning or native hypergraph storage before a benchmark demonstrates a need.

---

# 3. Key architectural decisions that must be resolved

## 3.1 Logical identity versus immutable version identity

A stable requirement is an enduring conceptual identity; each revision is a time-bound expression of that identity. W3C PROV’s `specializationOf` pattern similarly distinguishes a general entity from more specific time- or context-bound entities [S7]. **[R] The vector CLI should model both, never force one identifier to serve both roles.**

## 3.2 Direct edges versus addressable assertions

A binary edge is sufficient for cheap current navigation when its meaning is stable and no provenance is required. It is insufficient when the relation needs evidence, dates, confidence, versions, qualifiers, dispute state, or inheritance history. PROV’s qualified-influence pattern and RDF reification both provide standards-based precedents for describing a relationship through an addressable resource [S7][S10].

**[R] Canonical, consequential relations should be assertion records; current direct edges should be materialized indexes over active assertions.**

## 3.3 Current time, valid time, transaction time, and commit scope

A timestamp can mean several things:

- when a record was written;
- when its content became applicable;
- when an execution occurred;
- which code snapshot it used;
- when an external branch reference was observed.

Bitemporal graph research distinguishes valid time from transaction time and demonstrates snapshot and difference operations over graph history [S14][S15]. **[R] The vector CLI should introduce both time axes for claims and versions, while using immutable code snapshots for commit-scoped truth.**

## 3.4 Git as canonical backbone or external authority

Git commits bind a tree and parent commit identifiers in a content-addressed DAG; branches are lightweight movable references. Rebase creates new commits, force-push moves refs non-fast-forward, cherry-pick creates a new commit from an existing change, and rename detection is heuristic [S18-S23].

**[R] Treat Git’s object model as externally authoritative. Store immutable composite references and selected projections, not an independently mutable duplicate of the entire Git graph.**

## 3.5 Canonical data versus derived views

A feature hierarchy, a causal tree, and an impact graph are different projections over the same facts. Storing all of them independently creates conflicting sources of truth. Event-sourced systems commonly maintain query-optimized materialized views over immutable changes, but official guidance emphasizes the complexity and eventual-consistency tradeoffs [S16].

**[R] Canonical storage should remain small and composable; most trees, matrices, neighborhoods, and context bundles should be derived.**

## 3.6 Namespace and federation model

Repositories and workspaces need local autonomy, but shared libraries and multi-repository features require explicit cross-boundary relations. PROV bundles and RDF named graphs show how named graph collections can carry their own provenance and link across boundaries [S8-S10].

**[R] Every logical identity should be globally unique as `(namespaceId, logicalId)`, and every cross-namespace assertion should be explicit, permission-aware, and independently auditable.**

## 3.7 Relationship vocabulary

OSLC Requirements Management defines specific predicates such as `constrains`, `decomposes`, `implementedBy`, `satisfies`, `trackedBy`, and `validatedBy`; OSLC Quality Management separates test cases, execution records, results, scripts, and environments; OSLC Change Management distinguishes change requests and tasks [S4-S6].

**[R] Use specific, schema-controlled predicates grouped under broad internal categories.** A generic `relatedTo` should be reserved for weak association and should receive low retrieval weight.

## 3.8 Code-artifact granularity

Repository, service, module, API, file, symbol, generated artifact, and deployment unit all have different stability and indexing costs. SCIP demonstrates that definition/reference/implementation navigation can be maintained in an external language-agnostic code index [S27].

**[R] Canonicalize repositories, deployable components, APIs, selected modules, and only those files or symbols that participate in traceability. Keep dense symbol/reference graphs as revision-scoped projections.**

## 3.9 Retrieval truth and ranking

Recent graph-RAG research supports semantic seed retrieval followed by graph-guided expansion, graph ranking, or path organization, but reported gains are benchmark-specific and do not make generated graph links authoritative [S28-S30].

**[R] Semantic retrieval proposes seeds and unconnected candidates; explicit assertions remain the source of relational truth.**

## 3.10 Consistency model

The system will contain canonical assertions and one or more materialized indexes. **[R] Every assertion mutation must emit an idempotent projection update with a monotonic sequence or transaction identifier. Queries requiring forensic correctness must be able to bypass or verify materialized current edges against canonical assertions.**

---

# 4. Taxonomy of candidate graph topologies

The topology families in the research brief are not all mutually exclusive. Some are viable canonical organizing models; some are orthogonal capabilities; others are best treated as projections or specialized subgraphs.

| Topology family | Canonical role | Compatibility | Best use | Principal limitation |
|---|---|---|---|---|
| Rooted hierarchical graph | Weak standalone canonical model | Complementary with all others | Human browsing, feature/task decomposition | Artificial single-parent structure; poor provenance and cross-cutting links |
| Recursive work-breakdown graph | Specialized canonical subgraph | Complementary | Plans, tasks, subtasks, milestones | Work structure cannot represent the entire engineering truth |
| Explicit causal/provenance DAG | Strong canonical component | Core of hybrid model | Why/explanation/evidence chains | Real engineering influence can contain cycles and disputes; strict DAG rules may overconstrain |
| Artifact-centered traceability graph | Strong alpha organizing model | Combines well with assertions and Git refs | Agent starts from file/module/commit/task | Can underrepresent originating rationale unless pre-specification records are first-class |
| Event-sourced temporal graph | Strong historical model | Can back materialized property-graph views | Audit, replay, retrospective reconstruction | Query, schema evolution, and projection complexity |
| Hybrid state-and-event graph | Strong long-term canonical model | Integrates most families | Current navigation plus historical truth | Highest implementation complexity among practical options |
| Layered or multiplex graph | Strong logical architecture | Orthogonal to storage | Requirement/planning/code/test/Git separation | Layer boundaries can become silos without explicit cross-layer assertions |
| Federated namespace/workspace graph | Essential cross-cutting capability | Orthogonal | Cross-repository and shared-library links | Identity, authorization, and partial-failure complexity |
| Flat typed property graph | Strong alpha storage substrate | Base for most recommendations | Simple writes and traversals | Direct edges alone lose relationship history and qualifications |
| Ontology-oriented/RDF graph | Strong interoperability option | Export or alternate substrate | Formal vocabularies, federation, external standards | Operational and reasoning complexity; RDF itself is atemporal without an added model [S10] |
| Reified-edge/assertion-node topology | Essential selective capability | Complementary to property or RDF graph | Provenance, confidence, time, evidence, versioned endpoints | Edge-to-node expansion and query verbosity |
| Native hypergraph | Specialized option | Usually replaceable by activity nodes | N-ary execution/evidence facts | Ecosystem and query complexity; binary graphs model these well through an execution node |
| Bipartite/multipartite traceability graph | Useful structural discipline | Complementary | Intent → execution → evidence separation | Too coarse as a complete ontology; many entities legitimately span partitions |
| Git-native topology | Specialized backbone | External authority | Exact code ancestry and immutable snapshots | Does not model intent, requirements, rationale, test semantics, or mutable branch meaning |
| External-Git-reference topology | Essential integration pattern | Complementary | Reliable traceability without Git duplication | Requires Git availability or a bounded local cache |
| Derived-view topology | Essential read strategy | Complementary | Trees, matrices, impact and context bundles | Cannot compensate for weak canonical facts |
| Graph collections/named bundles | Useful namespace/provenance mechanism | Complementary | Dataset provenance, workspace snapshots, source separation | Collection membership itself needs temporal and authorization semantics |
| Identity-version object graph | Essential canonical identity pattern | Complementary | Stable navigation plus exact history | Requires explicit resolution rules and dual-ID query APIs |
| Execution/attestation graph | Essential evidence subgraph | Complementary | Tests, builds, reviews, deployments, dirty workspaces | High cardinality; retention and summarization required |
| CQRS/current-plus-history projections | Useful physical architecture | Complementary | Fast current graph with separately indexed history | Projection lag, repair, and operational overhead |
| Revision-scoped code-intelligence graph | Derived specialized projection | Complementary | Symbol references, call/dependency impact | Dense, revision-specific, and expensive to keep globally canonical |

## 4.1 Mutually exclusive choices

The following are genuine dominant-model alternatives when used as the sole canonical truth:

- current-state direct-edge graph versus pure event log;
- logical-ID-only edges versus version-ID-only edges;
- Git-as-authority versus graph-as-independent-copy-of-Git;
- native hyperedges versus activity/assertion nodes in a binary graph;
- ontology-first storage versus application-first typed property storage.

## 4.2 Complementary choices

The following should be combined:

- property graph plus selective assertion nodes;
- stable logical identities plus immutable versions;
- current materialized edges plus immutable historical assertions;
- layered lifecycle domains plus federated namespaces;
- external Git references plus execution attestations;
- semantic seed retrieval plus bounded graph expansion;
- canonical facts plus derived views.

## 4.3 Structures that should normally be projections

- feature trees;
- task trees when multiple decomposition schemes exist;
- causal explanation trees;
- traceability matrices;
- current-state graph snapshots;
- historical graph snapshots;
- Git slices beyond referenced objects;
- test-coverage status;
- impact-analysis neighborhoods;
- semantic-similarity edges;
- agent context bundles;
- graph communities and summaries.

---

# 5. Comparative analysis

## 5.1 Rooted hierarchy

A rooted hierarchy is easy to browse and cheap to render. It works well for a repository’s feature catalog or a recursive task plan. It fails when a requirement belongs to multiple features, a decision constrains several repositories, a test validates multiple requirements, or a shared library participates in several products. Treating every cross-cutting relation as a parent/child edge either duplicates records or destroys semantics.

**Conclusion:** retain hierarchy as a view or constrained structural subgraph, never as the sole canonical topology.

## 5.2 Explicit causal/provenance graph

This family maps directly to “why,” “because,” “supported by,” “invalidated by,” and “resulted in” questions. W3C PROV supplies mature distinctions among entities, activities, agents, derivation, invalidation, revision, usage, generation, and qualified influence [S7-S9]. It is therefore an excellent semantic foundation.

Its weakness is practical navigation. Agents often need the current requirement, file, test, or task immediately; making every simple structural relation an assertion node adds hops and tokens. In addition, temporal order is not proof of causation, and engineering feedback loops can create cycles.

**Conclusion:** use provenance semantics for consequential relations, but pair them with materialized direct edges and domain-specific predicates.

## 5.3 Artifact-centered traceability

An artifact-centered graph performs well because coding agents commonly start from a file, symbol, module, commit, task, or failing test. From that anchor, the graph can move backward to requirements and decisions and forward to tests, builds, and deployments. Empirical traceability work has shown the usefulness of capturing links through development work items rather than attempting to recover every link after the fact [S34].

The risk is implementation bias: the graph may richly describe code while losing the original request, stakeholder intent, or rejected alternatives. That would repeat the pre-specification traceability gap described in the literature [S2].

**Conclusion:** best alpha organizing principle, provided requests, requirements, and decisions remain first-class.

## 5.4 Event-sourced temporal graph

Event sourcing preserves every state-changing action and can reconstruct past state. Official architecture guidance also emphasizes that it changes concurrency, schema evolution, querying, and migration, and recommends adopting it only where auditability and reconstruction justify the cost [S16]. Empirical research reports event-versioning, projection rebuilds, and event-schema evolution as recurring challenges [S17].

A pure event log is not a natural agent navigation structure. It needs snapshots or materialized views, event upcasters, idempotent projections, and explicit ordering boundaries. Cross-entity and cross-repository ordering is not automatically total.

**Conclusion:** strongest specialized historical backbone, but too costly as the alpha’s sole source of readable state.

## 5.5 Hybrid state-and-event graph

The hybrid model stores current logical state for direct use and immutable events/assertions for audit and reconstruction. Temporal graph systems such as Aion and AeonG separate current graph objects from historical storage to reduce overhead on current queries, while GRADOOP demonstrates bitemporal vertices, edges, graph collections, snapshots, and difference operators at scale [S14][S15].

The model introduces projection consistency and more schemas, but those are manageable if events/assertions are canonical and current views are rebuildable.

**Conclusion:** best long-term architecture.

## 5.6 Layered or multiplex graph

Separating intent, planning, implementation, validation, Git, and organizational layers prevents overloaded node and edge semantics. The layers should not be physical silos; cross-layer assertions are the primary value. A layer label can influence traversal policy and context quotas.

**Conclusion:** use as a logical architecture and retrieval-control mechanism, not as independent stores that duplicate identities.

## 5.7 Federated namespace graph

A federated graph allows repository-local autonomy while linking shared components and cross-repository features. Namespace-qualified identities avoid collisions and support access policy. The hard problem is not graph theory but operational correctness: deleted workspaces, unavailable external systems, authorization differences, and duplicate proxies.

**Conclusion:** required for the stated target, introduced after local semantics stabilize.

## 5.8 Flat typed property graph

A typed property graph is the most practical substrate for the vector CLI because it matches typed records, JSON payloads, and explicit traversals. ISO/IEC 39075:2024 standardizes a property-graph query language, while current property-graph schema research is still evolving [S13]. The vector CLI need not wait for every standard feature; its JSON Schema system can enforce record and assertion shapes.

**Conclusion:** preferred implementation substrate, but direct property edges alone are insufficient for historical correctness.

## 5.9 RDF/ontology-oriented graph

RDF offers globally scoped identifiers, named datasets, vocabulary reuse, and formal reasoning. PROV, OSLC, SHACL, and OWL provide relevant standards. RDF 1.2 introduces a more convenient reifier/triple-term model, but RDF and SPARQL 1.2 remained on the W3C draft track in 2026, so an alpha should not depend on draft-only behavior [S10-S12]. RDF also states that its abstract graph is an atemporal snapshot; temporal semantics must be added explicitly [S10].

**Conclusion:** excellent export/interoperability profile and a viable alternate backend for organizations already invested in semantic-web infrastructure; not the default alpha choice.

## 5.10 Reified-edge or assertion-node topology

This model makes a relationship addressable and therefore able to carry version endpoints, time intervals, source, confidence, evidence, status, and supersession. It solves the hardest relationship-evolution problem. Used indiscriminately, it doubles hops and floods agent context with bookkeeping.

**Conclusion:** mandatory selectively; use materialized binary shortcuts for common current traversals.

## 5.11 Hypergraph-like topology

A test result relates a test case, execution, code snapshot, environment, configuration, runner, and outcome. A native hyperedge can express this directly. A binary graph can express it equally well by making `TestExecution` or `Attestation` a node. In-toto’s statement and link formats follow that activity/attestation pattern: immutable subjects are bound by digest to a typed predicate, with materials, products, command, environment, and byproducts [S25][S26].

**Conclusion:** use execution/assertion nodes rather than requiring native hypergraph storage.

## 5.12 Multipartite intent–execution–evidence graph

Partitioning records into intent, execution, and evidence is a useful discipline. It distinguishes “this test case is designed to validate R” from “this particular run against snapshot S produced a passing result.” OSLC QM similarly separates test cases, execution records, results, scripts, and environments [S5].

**Conclusion:** adopt as a layer taxonomy inside the hybrid graph, not as a restrictive standalone topology.

## 5.13 Git-native topology

Git is excellent for immutable code snapshots and ancestry. It is not a requirements or evidence model. A branch is a movable pointer; rebasing and cherry-picking create different commits; a force push can move a remote ref; rename continuity is inferred rather than stored [S18-S23].

**Conclusion:** Git is an external lineage graph connected to the knowledge graph, not its complete canonical backbone.

## 5.14 External-Git-reference topology

This stores repository identity, object format, commit OID, tree OID, parent OIDs when needed, paths/blob OIDs, and observed refs. It minimizes duplication while preserving exact code bindings. It can lazily project a bounded ancestry slice.

**Conclusion:** preferred Git integration model.

## 5.15 Derived-view topology

Derived views let one canonical graph support different user and agent questions. The risk is projection lag or treating a derived summary as a source of truth. Every view should expose a build version, source watermark, and provenance.

**Conclusion:** essential read architecture, never a substitute for canonical assertions.

---

# 6. Weighted ranking table

## 6.1 Criteria and method

The scores below use the weights specified in the research brief. A higher score is better. For **relationship-maintenance complexity**, a high score means simpler and less failure-prone maintenance. The weighted total is:

```text
weightedTotal = Σ(score_i × weight_i) / 10
```

A score of 10 across every criterion would produce 100. These are reasoned architecture scores, not benchmark measurements. They should be revisited after the prototype.

Abbreviations:

- **CP** causal/provenance accuracy, weight 15
- **HV** historical/version correctness, weight 15
- **QW** required query workloads, weight 15
- **AR** agent retrieval quality, weight 15
- **MC** maintenance simplicity, weight 10
- **GT** Git traceability, weight 8
- **SC** schema clarity/evolvability, weight 7
- **XR** cross-repository support, weight 5
- **OE** operational efficiency, weight 5
- **IM** incremental migration feasibility, weight 5

| Rank | Dominant canonical design | CP | HV | QW | AR | MC | GT | SC | XR | OE | IM | Weighted total |
|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | Layered bitemporal hybrid state/event graph with versioned assertions | 10 | 10 | 10 | 9 | 6 | 9 | 8 | 9 | 7 | 7 | **88.8** |
| 2 | Artifact-centered typed property graph, dual identity, selective assertions | 8.5 | 8 | 9 | 9 | 8 | 9 | 8.5 | 8 | 8 | 9 | **85.4** |
| 3 | Explicit causal/provenance DAG with qualified assertions | 10 | 7 | 8.5 | 8.5 | 7 | 7 | 8 | 7.5 | 8 | 8 | **81.0** |
| 4 | Event-sourced provenance ledger with materialized graph projections | 9 | 10 | 9 | 7.5 | 5 | 8.5 | 7 | 8 | 6 | 5 | **79.5** |
| 5 | Layered/multiplex lifecycle graph, current-state dominant | 8 | 6 | 8 | 9 | 8 | 7.5 | 8.5 | 9 | 8.5 | 8 | **79.2** |
| 6 | Multipartite intent–execution–evidence graph | 8.5 | 6.5 | 8 | 8 | 8 | 7 | 9 | 7.5 | 8 | 8.5 | **78.4** |
| 7 | RDF/PROV/SHACL ontology-oriented graph | 9.5 | 8.5 | 8.5 | 7 | 5.5 | 7.5 | 8 | 10 | 6.5 | 5.5 | **78.4** |
| 8 | Derived-view-first flat canonical records | 6.5 | 6.5 | 7.5 | 8 | 8 | 6.5 | 8.5 | 8 | 9 | 9 | **74.9** |
| 9 | Flat typed property graph with direct edges only | 6 | 5 | 7 | 8 | 9 | 6.5 | 8.5 | 8 | 9 | 10 | **72.7** |
| 10 | Native hypergraph | 8.5 | 8 | 8 | 7 | 4.5 | 8 | 6 | 8 | 5 | 4 | **70.9** |
| 11 | Git-native topology | 5 | 8 | 6.5 | 6.5 | 7.5 | 10 | 6 | 5 | 8.5 | 7.5 | **69.2** |
| 12 | Version-ID-only graph with copied relationships | 8 | 9 | 8 | 6 | 3 | 7 | 6.5 | 7 | 4 | 5 | **67.7** |
| 13 | Logical-ID-only relationship graph | 5 | 3 | 6 | 8 | 9 | 4 | 8 | 8 | 9 | 10 | **64.3** |
| 14 | Rooted hierarchical / recursive work graph | 4 | 4 | 6 | 7 | 9 | 4 | 7.5 | 5 | 9 | 10 | **61.0** |

## 6.2 Interpretation

The top two designs are close because both use a property graph, stable logical identities, immutable versions, explicit predicates, and external Git references. The long-term design gains historical and causal correctness through bitemporality, immutable activities, and universal support for qualified assertions. The alpha design avoids applying that machinery where it has not yet earned its cost.

The causal/provenance DAG ranks third because it explains decisions and consequences exceptionally well, but it is weaker as a current-state navigation model and needs careful handling of cycles and temporal versions.

The event-sourced model is the historical specialist. Its lower overall score reflects projection, event-schema, and migration costs—not a weakness in auditability.

RDF/PROV/SHACL scores strongly for interoperability and formal semantics but loses points on incremental implementation and operational simplicity. It becomes preferable when cross-organization standard exchange is a primary requirement rather than a future option.

The lower-ranked alternatives are not useless:

- A hierarchy is appropriate for a task plan or feature outline.
- A Git-native slice is ideal for code ancestry.
- A flat graph is an excellent temporary alpha substrate.
- A native hypergraph may be warranted if future workloads require direct hyperedge algebra at scale.

They rank poorly only when asked to serve as the complete canonical model.

---

# 7. Detailed analysis of every ranked candidate

## 7.1 Rank 1 — Layered bitemporal hybrid state/event graph with versioned assertions

**Why it ranks highly:** It preserves current state, historical state, recorded belief, evidence, version-specific endpoints, and external Git identity while allowing efficient materialized views. It can answer all 25 required query workloads without changing the canonical model.

**Failure risks:** assertion growth, projection lag, complex carry-forward rules, and developer confusion between valid time, transaction time, and execution time.

**When to choose:** long-lived agentic systems where incorrect historical or causal context can produce costly changes.

## 7.2 Rank 2 — Artifact-centered typed property graph with dual identity and selective assertions

**Why it ranks highly:** It matches the vector CLI’s existing primitives, starts from the objects coding agents actually encounter, supports semantic and relational retrieval, and introduces assertion records only for evidence- or time-sensitive relations.

**Failure risks:** selective reification can become inconsistent if the boundary is informal. The relationship registry must state which predicates are always asserted versus permitted as simple materialized edges.

**When to choose:** the initial alpha and any deployment where implementation speed matters but migration to the full hybrid must remain possible.

## 7.3 Rank 3 — Explicit causal/provenance DAG with qualified assertions

**Why it ranks highly:** It offers the clearest “why” and “what caused or supported this?” answers and aligns with PROV’s qualified relations. It is well suited to safety, audit, or regulated workflows.

**Failure risks:** engineering causes can be disputed, cyclic, or only partially ordered. Treating every temporal predecessor as a cause produces false certainty. Navigation can become verbose.

**When to choose:** when explanation and evidence chains dominate over task-tree and code-browsing convenience.

## 7.4 Rank 4 — Event-sourced provenance ledger with materialized graph projections

**Why it ranks highly:** Immutable events and replay offer exact change history, corrections through compensating events, and rebuildable views.

**Failure risks:** event schema evolution, replay cost, projection consistency, cross-stream ordering, and a poor direct query surface. Official guidance explicitly cautions that event sourcing is complex and should be used selectively [S16].

**When to choose:** forensic audit, compliance, or when every mutation must be attributable and replayable.

## 7.5 Rank 5 — Layered/multiplex lifecycle graph, current-state dominant

**Why it ranks highly:** Clear domain layers improve schema comprehension and agent context budgeting. It supports federation well.

**Failure risks:** without versioned assertions, historical edges remain ambiguous. Separate layer implementations can become silos.

**When to choose:** current-state portfolio and lifecycle navigation where historical reconstruction is secondary.

## 7.6 Rank 6 — Multipartite intent–execution–evidence graph

**Why it ranks highly:** It prevents a designed validation relation from being confused with an observed passing result. It supports orphan and coverage queries naturally.

**Failure risks:** strict partitions cannot represent entities that serve multiple roles, and it needs additional structural, dependency, and lineage semantics.

**When to choose:** test/evidence-heavy workflows and as a conceptual layer model inside the recommended topology.

## 7.7 Rank 7 — RDF/PROV/SHACL ontology-oriented graph

**Why it ranks highly:** Globally scoped identifiers, reusable standards, formal shapes, and federation are strong. PROV and OSLC already model many relevant concepts [S4-S12].

**Failure risks:** ontology governance, open-world assumptions, inference cost, draft RDF 1.2 features, and a steeper application-development curve.

**When to choose:** standards-based data exchange across tools or organizations, or where an RDF platform already exists.

## 7.8 Rank 8 — Derived-view-first flat canonical records

**Why it ranks moderately:** It keeps writes simple and can incrementally add projections.

**Failure risks:** derived algorithms cannot recover provenance or endpoint versions that were never stored. Historical ambiguity becomes permanent.

**When to choose:** exploratory prototypes whose data is disposable, not the persistent vector CLI knowledge base.

## 7.9 Rank 9 — Flat typed property graph with direct edges only

**Why it ranks moderately:** Fast, understandable, scalable, and easy to migrate into the alpha design.

**Failure risks:** edge metadata becomes overloaded, relationship history is mutated in place, and copied edges become stale.

**When to choose:** Phase 0 experiments only, provided every edge receives a stable ID and future assertion migration is planned.

## 7.10 Rank 10 — Native hypergraph

**Why it ranks lower:** It represents N-ary relations elegantly.

**Failure risks:** weaker tooling, harder schema constraints, unfamiliar query plans, and unnecessary complexity because activity/attestation nodes already solve the important N-ary cases.

**When to choose:** only after benchmarks show repeated high-cost joins around execution nodes that native hyperedges materially improve.

## 7.11 Rank 11 — Git-native topology

**Why it ranks lower overall:** Git perfectly identifies code snapshots and ancestry but does not encode requirements, decisions, evidence semantics, or stable file identity.

**When it is preferable:** bounded code-history queries and repository-local lineage projections.

## 7.12 Rank 12 — Version-ID-only graph with copied relationships

**Why it ranks lower:** It provides exact historical endpoints but creates write amplification, duplicated context, and brittle current navigation. Every version requires edge copying even when semantics are unchanged, and omission creates false orphaning.

**When it is preferable:** immutable archival snapshots with small graphs and infrequent updates.

## 7.13 Rank 13 — Logical-ID-only relationship graph

**Why it ranks lower:** It is excellent for current navigation but cannot answer which endpoint versions applied when a decision, test, or review occurred.

**When it is preferable:** purely current-state catalogs where historical claims are explicitly out of scope.

## 7.14 Rank 14 — Rooted hierarchical / recursive work graph

**Why it ranks lowest:** Most required workloads are cross-cutting, temporal, causal, or evidentiary. A tree answers only a subset and encourages duplicate placement.

**When it is preferable:** a derived UI outline, backlog breakdown, or permission inheritance tree.


---

# 8. Top-three recommendations

## 8.1 Recommendation 1: Layered bitemporal hybrid state/event graph with versioned assertions

### A. Topology description

This is the recommended long-term topology.

**Node model**

- A `LogicalRecord` represents an enduring concept such as requirement `REQ-101`, decision `ADR-12`, or code artifact `PaymentMiddleware`.
- A `RecordVersion` is an immutable expression of one logical record.
- A `RelationshipAssertion` is an immutable or append-corrected statement that a typed relation held between two resolved record versions during a valid interval.
- An `Activity` represents something that happened: test execution, build, review, deployment, observation, migration, or agent action.
- An `EvidenceRecord` or `Attestation` records a result or claim produced by an activity and binds it to immutable subjects where possible.
- An `ExternalReference` identifies authoritative objects in Git, CI, issue trackers, package registries, code indexes, or deployment systems.
- A `Snapshot` binds the exact set of repository revisions, dirty-worktree state, configuration, environment, and toolchain used by an activity.

**Edge model**

Canonical consequential relationships are represented by `RelationshipAssertion` records. A current materialized edge such as:

```text
Requirement --validatedBy--> TestCase
```

is a query accelerator generated from the active assertion, not a second independently editable fact. Simple system lineage such as `RecordVersion --revisionOf--> LogicalRecord` can remain a direct system-managed edge because its semantics are immutable and intrinsic.

**Layer model**

1. Intent: requests, features, requirements, invariants, decisions.
2. Planning: change requests, work items, task decomposition.
3. Implementation: repositories, components, code artifacts, dependencies.
4. Validation: test cases, executions, reviews, findings, evidence.
5. Git and external authority: commits, refs, pull requests, CI runs, releases.
6. History and provenance: versions, assertions, activities, supersession.
7. Retrieval: embeddings, semantic candidates, derived summaries, context bundles.

The layers are labels and policy domains inside one connected graph. They are not isolated databases.

**Temporal model**

- `validFrom` / `validTo`: when the version or assertion applies in the modeled engineering world.
- `txFrom` / `txTo`: when the vector CLI stored that belief.
- `observedAt`: when a mutable external fact, such as a branch head, was observed.
- `executedAt`: when an activity occurred.
- `snapshotId`: the exact code/configuration state used by an execution.

**Namespace model**

The global identity is `(namespaceId, logicalId)`. Cross-namespace links are normal assertions with explicit authorization, ownership, and source provenance. Local aliases can resolve to global identities, but aliases are not canonical identifiers.

### B. Canonical record types

Minimum long-term types:

| Type | Canonical role | Notes |
|---|---|---|
| `Namespace` / `Workspace` | Identity and authorization boundary | A repository, product, program, or organization may own one or more namespaces |
| `Repository` | External Git repository identity | Canonical URL/host plus object format and aliases |
| `Component` | Deployable service, package, module, API, or application | `kind` distinguishes subtypes |
| `Feature` | User- or system-visible capability | May span repositories |
| `Requirement` | Behavioral, quality, interface, security, or invariant claim | `kind=invariant` avoids a separate alpha type |
| `Decision` | Architecture, product, operational, or security decision | Alternatives and rationale live in versions |
| `ChangeRequest` | Originating requested change or defect | Separate from work execution |
| `WorkItem` | Plan, task, subtask, todo, investigation | `kind` and recursive `parent` replace separate todo-list/task types |
| `CodeArtifact` | Selected traceable file, symbol, API, schema, module, or generated artifact | Dense symbol data remains an external projection |
| `ExternalDependency` | Package, service, API, infrastructure, or data dependency | Version/range is versioned content |
| `TestCase` | Reusable validation design | Distinct from execution and result [S5] |
| `ExecutionRun` | Immutable test/build/review/deploy activity | Can have several results or findings |
| `Result` / `Finding` | Outcome produced by a run | Pass, fail, skipped, warning, stale, review finding |
| `Review` | Evidence-bearing human or agent review | May be modeled as a specialized activity |
| `Evidence` / `Attestation` | Addressable support or contradiction | Prefer immutable digest-bound subjects [S24-S26] |
| `CodeSnapshot` | Exact single- or multi-repository working state | Required for dirty trees and multi-repository execution |
| `GitCommitProjection` | Selectively cached commit metadata | External Git remains authoritative |
| `RelationshipTypeDefinition` | Predicate schema and lifecycle policy | Source/target types, inverse, cardinality, temporal and carry policy |
| `RelationshipAssertion` | Canonical qualified relation | Stores logical and exact version endpoints |

Recommended consolidation and deferral:

- Combine `TodoList` and `Task` into recursive `WorkItem`; preserve `kind`, `status`, and grouping metadata.
- Represent `Invariant` as a `Requirement` kind unless it needs different validation or access rules.
- Combine architecture and product decisions into `Decision` with `kind`.
- Separate `TestCase`, `ExecutionRun`, and `Result` in the long-term model. In alpha, a run may contain one inline outcome if migration is reserved.
- Keep branches as external mutable refs plus observations, not enduring domain truth.
- Project only referenced commits; do not ingest every commit by default.
- Defer full call graphs, every file/symbol, raw CI logs, and complete Git ancestry.

### C. Relationship catalog

The minimum vocabulary is defined fully in Section 12. The most important rule is that predicate and category are separate:

```text
predicate = validates
category  = validation
```

The broad category supports policies and ranking; the predicate supplies precise meaning. Consequential predicates are first-class, schema-controlled assertion types. A generic `relatedTo` is permitted only for weak association and receives low retrieval weight.

Canonical direction is stored once. Inverses are generated by query planning, for example:

```text
TestCase --validates--> Requirement
Requirement <-validatedBy-- TestCase
```

Only high-volume inverse indexes are materialized. Both directions resolve to the same assertion ID.

### D. Versioning behavior

**Requirement changes**

1. Create `RequirementVersion(n+1)`; never mutate version `n`.
2. Diff structured and narrative content.
3. Evaluate each active incident assertion under its registered carry policy.
4. Preserve old assertions for the old version.
5. Create new assertion segments only when the relation remains semantically valid.
6. Mark validation evidence scoped to the old requirement version as historical, not current proof.
7. Flag dependent decisions, implementations, and tests for review when the changed fields overlap their declared dependency scope.

**Decision is superseded**

Create a new decision version or new logical decision according to semantics:

- Corrected wording or refined rationale: new version of the same logical decision.
- A materially different chosen alternative: usually a new logical decision plus `supersedes` and `invalidates`/`revises` assertions.

The superseded decision remains historically active for the interval during which it governed implementation.

**Task is reopened**

Create a new task version with a reopened state and activity event. Do not erase prior completion. Existing produced artifacts remain attached to the exact task version/activity that produced them. Current `addresses` or `tracks` assertions may carry forward; completion evidence does not.

**Test case evolves**

Create a test-case version. The design relation `validates` may carry forward only after confirming that changed steps and assertions still exercise the target requirement version. Prior executions remain bound to the test-case version they ran.

**Test is rerun**

Create a new immutable `ExecutionRun` and one or more `Result` records. Reusing or versioning the test-case record is unnecessary unless the test design changed.

**Code artifact is renamed**

The current code-artifact logical identity may remain stable if continuity is supported by repository history or explicit human/agent confirmation. Add a version with the new locator and a qualified `movedFrom`/`derivedFrom` assertion carrying method and confidence. Because Git rename detection is heuristic, path similarity alone must not silently create certain identity [S22].

**Branch is merged or abandoned**

Record an immutable observation/activity that the ref pointed to a particular commit and was merged, deleted, or abandoned at an observed time. The branch name remains a mutable external reference. Preserve task, review, commit, and unmerged-artifact links; do not infer that deletion means the work never existed.

**A related record receives a new version**

Historical assertions keep their original endpoint version. A new assertion segment is created only when the logical relation remains current. The relationship type's carry policy and any field-level dependency selector determine whether it is continued, revalidated, recomputed, or terminated.

### E. Worked example

The expanded graph appears in Section 15. The compact lifecycle is:

```text
CR-17 duplicate payment retries
  addresses -> Feature F-PAY-IDEMP
F-PAY-IDEMP
  decomposes -> REQ-101 v1 (24-hour idempotency)
REQ-101 v1
  justifiedBy -> ADR-12 v1 (Redis lock)
  implementedBy -> PaymentMiddleware v1
  validatedBy -> TC-41 v1
W-200
  addresses -> REQ-101 v1
  decomposes -> W-201 migration, W-202 middleware, W-203 tests
W-202
  produces -> PaymentMiddleware v1
PaymentMiddleware v1
  committedIn -> commit C6
TR-89
  executes -> TC-41 v1
  executedAgainst -> Snapshot S-C6
  produces -> FAIL
Evidence E-14
  contradicts -> ADR-12 v1
ADR-12 v2 / ADR-18
  supersedes -> ADR-12 v1
REQ-101 v2
  revisionOf -> REQ-101
  valid scope -> 72 hours per merchant
PaymentMiddleware v2
  committedIn -> C9
TR-101
  executedAgainst -> S-C9
  supports -> REQ-101 v2
```

The current view shows only active requirement/decision/implementation/test links. An `as-of` query at commit `C6` resolves the old requirement and decision assertions plus the failing run.

### F. Retrieval walkthrough

**Why am I changing this?**

Resolve the file or task, traverse incoming `implements`, `addresses`, `constrains`, and `justifiedBy` assertions, then rank the shortest supported causal paths to the originating change request. Include rationale and evidence but suppress unrelated descendants.

**What could this change break?**

Traverse reverse implementation and dependency assertions, then expand to tests, consumers, APIs, and cross-repository components. Apply changed-field selectors and code-index impact candidates. Distinguish confirmed links from semantic or static-analysis candidates.

**Which tests prove this is correct?**

Find current test cases linked by `validates`; then require passing execution evidence whose snapshot, test-case version, requirement version, environment constraints, and freshness policy match the current claim. A designed test with no qualifying run is coverage intent, not proof.

**What was true at commit X?**

Resolve a repository or workspace snapshot containing `X`, then evaluate assertions valid for that snapshot's engineering interval and versions. For a multi-repository feature, use the recorded workspace/release manifest rather than assuming one commit determines all code.

**Which context is relevant but not explicitly connected?**

After deterministic retrieval, run semantic search over immutable record versions and derived relationship summaries. Exclude already reached logical IDs, rerank by namespace, type, recency, and graph proximity, and label every semantic-only candidate as inferred rather than explicit.

### G. Failure modes and mitigations

| Failure mode | Mitigation |
|---|---|
| Assertion and edge explosion | Reify only consequential relations; compact closed history; retain direct materialized indexes |
| Stale inherited assertions | Predicate-specific carry policy, dependency selectors, `pendingRevalidation`, and stale-link audits |
| Confusion among time axes | Required field names, query modes, visual labels, and schema rules preventing ambiguous `timestamp` fields |
| Projection lag | Transaction watermark, idempotent projection log, rebuild command, and forensic query path over canonical assertions |
| Cycles | Reject cycles only for strictly acyclic structural predicates; detect and summarize strongly connected dependency/causal components |
| Context overload | Weighted bounded traversal, per-layer budgets, path compression, and logical-ID deduplication |
| Excessive schema rigidity | Version relationship definitions and allow controlled extension predicates in experimental namespaces |
| Excessive flexibility | Closed core vocabulary, JSON Schema validation, source/target constraints, and linting |
| Conflicting truth sources | Declare authority per field/type; store observations and disputes rather than overwriting external facts |
| Retrospective corrections erase history | Bitemporal correction: close transaction interval and append corrected assertion without changing prior recorded belief |

---

## 8.2 Recommendation 2: Artifact-centered typed property graph with dual identity and selective assertions

### A. Topology description

This is the recommended alpha topology. It uses the vector CLI's natural typed-record and relationship model and organizes common queries around artifacts encountered by coding agents: task, requirement, file, module, commit, test, or review.

Every versioned domain record has:

```text
(namespaceId, logicalId, versionId, versionNumber, createdAt, status)
```

Most current structural relations can be traversed as direct typed edges. Each edge still receives a stable relationship/assertion ID. The following predicates must be assertion records from the beginning:

- `justifiedBy`, `supports`, `contradicts`, `invalidatedBy`;
- `supersedes` and explicit relationship replacement;
- `executedAgainst`, `committedIn`, and snapshot binding;
- any relation with confidence, temporal scope, evidence, or independently evolving lifecycle.

Other predicates may begin as direct edges whose metadata contains exact endpoint versions and an upgrade path to a full assertion record. This boundary must be declared in the relationship registry, not decided ad hoc by each caller.

### B. Canonical record types

Alpha minimum:

1. `Namespace`
2. `Repository`
3. `Feature`
4. `Requirement`
5. `Decision`
6. `ChangeRequest`
7. `WorkItem`
8. `CodeArtifact`
9. `TestCase`
10. `ExecutionRun` with one or more outcomes
11. `Review`
12. `CodeSnapshot`
13. `ExternalReference`
14. `RelationshipTypeDefinition`
15. `RelationshipAssertion` for the mandatory predicate subset

Defer separate `Evidence`, `Result`, `Deployment`, full dependency registry, and full bitemporal corrections until they are required. Preserve fields that allow lossless migration.

### C. Relationship catalog

Begin with approximately 18 predicates rather than the complete long-term catalog:

```text
contains, decomposes, addresses, tracks,
requires, dependsOn, constrains,
justifiedBy, implements, modifies, produces,
validates, supports, contradicts,
executedAgainst, committedIn,
revisionOf, supersedes
```

All predicates have canonical direction, allowed endpoint types, inverse labels, carry policy, and current/historical behavior. `relatedTo` is allowed but should fail a lint warning when a more specific predicate exists.

### D. Versioning behavior

The alpha should implement the same five carry policies as the long-term design, even if it initially supports only current validity plus immutable creation/closure timestamps. This avoids a later data rewrite.

- Requirement changes create a new version and run relationship classification.
- Decisions are superseded explicitly; current edges move only through new assertions.
- Reopened tasks create a new version and activity entry.
- Test reruns create new run records.
- Code renames create new artifact versions and a continuity assertion.
- Branch state is captured as an external observation.
- Exact endpoint version IDs are recorded on every authored relation, including simple edges.

### E. Example graph

The same payment-idempotency example can be stored with direct current edges for:

```text
Feature -> Requirement
WorkItem -> Requirement
CodeArtifact -> Repository
TestCase -> Requirement
```

and assertion records for:

```text
Decision --justifiedBy--> Evidence
ExecutionRun --executedAgainst--> CodeSnapshot
Result --supports/contradicts--> RequirementVersion
DecisionVersion --supersedes--> DecisionVersion
CodeArtifactVersion --committedIn--> GitCommit
```

This yields short common traversals while preserving exact proof and history where mistakes would be consequential.

### F. Retrieval walkthrough

Use exact graph anchors first. Starting from a file, retrieve its current feature, requirements, decisions, work items, tests, and recent qualifying runs in one- or two-hop traversals. Semantic retrieval is used for absent links and then clearly marked as a candidate. Commit scope resolves through `CodeSnapshot`.

The alpha should expose a `context` command that returns:

- target artifact and task;
- linked current requirements and decisions;
- affected dependencies and consumers;
- qualifying tests and latest outcomes;
- unresolved or stale relationships;
- a small semantic-neighbor section.

### G. Failure modes and mitigations

The largest risk is an inconsistent split between direct edges and assertion records. Mitigate it through a relationship registry with `storageMode = direct | asserted | materialized`, immutable edge IDs, exact version endpoints on all authored links, and a migration command that upgrades a direct edge into an assertion without changing its identity.

A second risk is treating current-only timestamps as sufficient indefinitely. Add bitemporal columns or assertion segments in Phase 3 before retrospective corrections become common.

---

## 8.3 Recommendation 3: Provenance-first causal graph with qualified assertions

### A. Topology description

This design makes explanation the organizing principle. Requirements, decisions, artifacts, activities, evidence, and outcomes are connected through qualified causal and provenance assertions. A strict global DAG is not required; instead, only predicates declared acyclic are constrained as DAGs. Feedback loops and disputed influences are permitted and surfaced.

It aligns closely with PROV's distinction among entities, activities, agents, generation, usage, derivation, invalidation, and qualified influence [S7-S9]. Domain predicates specialize these broad concepts.

### B. Canonical record types

- `Entity`: typed into request, requirement, decision, artifact, result, evidence, or external object.
- `Activity`: planning, implementation, test, build, review, deployment, observation.
- `Agent`: human, team, service, or autonomous agent where authorship matters.
- `EntityVersion` and `Assertion`.
- Domain facade types matching the vector CLI's JSON schemas so callers do not need to speak generic PROV vocabulary.

For practical agent use, retain explicit `Feature`, `Requirement`, `Decision`, `WorkItem`, `CodeArtifact`, and `TestCase` types rather than collapsing everything into generic `Entity` at the API boundary.

### C. Relationship catalog

Core provenance relations:

```text
used, generated, derivedFrom, revisionOf, invalidatedBy,
attributedTo, associatedWith, informedBy
```

Domain specializations:

```text
addresses, justifiedBy, constrains, implements,
validates, supports, contradicts, produces,
executedAgainst, committedIn, supersedes
```

Every consequential relation is qualified and independently citable.

### D. Versioning behavior

A new record version is a new entity specialization/revision. Assertions are never copied invisibly; a carry-forward activity explicitly emits successor assertions or closes old validity. An evidence record remains attached to the exact claim/version it supported. This is the cleanest historical model but creates more records and longer paths.

### E. Example graph

The payment example becomes a causal chain:

```text
CR-17 -> motivated -> RequirementActivity -> generated -> REQ-101 v1
REQ-101 v1 -> influenced -> DecisionActivity -> generated -> ADR-12 v1
ADR-12 v1 -> informed -> ImplementationActivity -> generated -> Artifact v1
Artifact v1 -> usedBy -> TestExecution TR-89 -> generated -> Failure E-14
E-14 -> informed -> RevisionActivity -> invalidated -> ADR-12 v1
RevisionActivity -> generated -> ADR-18 and REQ-101 v2
```

This provides excellent explanation but is less concise for routine current-state browsing.

### F. Retrieval walkthrough

Causal queries use path templates constrained by relation semantics, not arbitrary reachability. For example, "why" traverses backward through `generatedBy`, `informedBy`, `justifiedBy`, and `motivatedBy`; impact traverses forward through `constrains`, `implements`, `dependsOn`, and `usedBy`. Each returned path retains assertion IDs and evidence.

### G. Failure modes and mitigations

- **False causality:** require explicit relation strength (`causes`, `contributesTo`, `informedBy`, `precededBy`) and never infer cause from time alone.
- **Cycles:** allow feedback relations; reject only predicates declared acyclic; summarize cyclic components.
- **Query verbosity:** expose domain-specific path macros and current materialized shortcuts.
- **Agent overload:** compress activities into explanation paths and omit provenance bookkeeping unless requested.
- **Ontology drift:** maintain a small core plus versioned domain extensions.

---

# 9. Recommended canonical topology

## 9.1 Canonical layers and authorities

The recommended system has one logical graph but several truth authorities:

| Layer | Canonical truth | Authority |
|---|---|---|
| Logical identity | Namespace-qualified logical record | vector CLI |
| Record content | Immutable record version | vector CLI |
| Relationship meaning | Versioned assertion | vector CLI or identified external source |
| Execution fact | Immutable activity/run | Originating runner plus vector CLI ingestion record |
| Result/evidence | Immutable attestation/finding | Producing system and signer |
| Source code | Git object database | Git repository |
| Branch/tag state | Timestamped observation of ref | Git host/repository at observation time |
| Code intelligence | Revision-scoped index | SCIP/language indexer |
| Current navigation | Materialized view | Rebuildable vector CLI projection |
| Semantic similarity | Derived retrieval index | Rebuildable embedding process |

No projection may silently override its canonical source.

## 9.2 Core object schemas

### Logical record

```json
{
  "logicalId": "REQ-101",
  "namespaceId": "payments-api",
  "type": "Requirement",
  "currentVersionId": "req-101-v4",
  "status": "active",
  "createdAt": "2026-01-12T15:04:00Z",
  "authority": "vector-cli",
  "aliases": ["PAY-IDEMP-REQ"]
}
```

### Immutable record version

```json
{
  "versionId": "req-101-v4",
  "logicalId": "REQ-101",
  "namespaceId": "payments-api",
  "versionNumber": 4,
  "schemaVersion": "requirement/2.1",
  "content": {},
  "contentDigest": "sha256:...",
  "validFrom": "2026-07-20T14:00:00Z",
  "validTo": null,
  "txFrom": "2026-07-20T14:02:11Z",
  "txTo": null,
  "createdBy": "agent:planning-7",
  "revisionReason": "Extend idempotency scope to 72 hours per merchant"
}
```

### Relationship assertion

```json
{
  "assertionId": "rel-7f2a",
  "predicate": "validates",
  "category": "validation",
  "source": {
    "namespaceId": "payments-api",
    "logicalId": "TC-41",
    "versionId": "tc-41-v2"
  },
  "target": {
    "namespaceId": "payments-api",
    "logicalId": "REQ-101",
    "versionId": "req-101-v4"
  },
  "status": "active",
  "supportStatus": "inherited-verified",
  "validFrom": "2026-07-20T14:00:00Z",
  "validTo": null,
  "txFrom": "2026-07-20T14:02:11Z",
  "txTo": null,
  "assertedAt": "2026-07-20T14:02:11Z",
  "assertedBy": "agent:test-maintainer",
  "evidenceIds": ["review-22"],
  "confidence": 1.0,
  "inheritedFromAssertionId": "rel-61d8",
  "supersedesAssertionId": null,
  "qualifiers": {
    "scope": ["acceptance-criterion:retry-window"],
    "environmentPolicy": "ci-linux-postgres16"
  },
  "schemaVersion": "relationship-assertion/1.0"
}
```

### Code snapshot

```json
{
  "snapshotId": "snap-20260720-0091",
  "kind": "workspace",
  "repositories": [
    {
      "repositoryId": "payments-api",
      "baseCommitOid": "sha1:abc...",
      "treeOid": "sha1:def...",
      "indexTreeOid": "sha1:ghi...",
      "patchDigest": "sha256:...",
      "untrackedManifestDigest": "sha256:..."
    },
    {
      "repositoryId": "auth-lib",
      "baseCommitOid": "sha1:jkl...",
      "treeOid": "sha1:mno..."
    }
  ],
  "configurationDigest": "sha256:...",
  "toolchainDigest": "sha256:...",
  "environmentDigest": "sha256:...",
  "capturedAt": "2026-07-20T15:12:00Z"
}
```

## 9.3 Assertion lifecycle

Assertions are append-managed. A correction does not overwrite the prior assertion. It closes the old transaction interval and appends a corrected assertion or assertion revision. An engineering change closes valid time and creates a successor segment. These are different operations:

```text
Engineering truth changed: close validTo.
Our knowledge was corrected: close txTo and append corrected transaction version.
```

The implementation may physically store assertion revisions in one table/document family, but the API must preserve both semantics.

## 9.4 Materialized current edges

The current edge index contains only assertions satisfying:

```text
status == active
AND valid interval includes query valid time
AND transaction interval includes query recorded-at time
AND endpoint versions are visible
AND authorization policy permits both endpoints
```

Each edge carries the canonical `assertionId` and projection watermark. It cannot be edited directly.

## 9.5 Why a single canonical topology is sufficient

One composable canonical model can support all required views because it stores the irreducible facts:

- identity;
- immutable content versions;
- qualified relation history;
- activities and evidence;
- external immutable references;
- time and authority.

Multiple synchronized *physical indexes* are justified for performance. Multiple independently editable semantic representations are not.

---

# 10. Recommended derived views

| View | Inputs | Build/query method | Materialize? | Freshness requirement |
|---|---|---|---|---|
| Feature hierarchy | `contains`, `decomposes`, `partOf` | Rooted traversal with cycle guard | Optional | Near-real-time |
| Requirement traceability matrix | requirements, implementations, tests, evidence | Predicate-constrained joins and coverage status | Yes for dashboards | Minutes |
| Causal explanation tree | cause/justification/evidence paths | K-shortest supported paths; collapse repeated nodes | On demand/cached | Watermarked |
| Task breakdown tree | `decomposes` among work items | Rooted traversal; show shared nodes as references | Optional | Near-real-time |
| Git history slice | referenced commits and parent OIDs | Lazy external traversal/cached projection | Bounded cache | Repository-defined |
| Test coverage graph | `validates` plus qualifying run evidence | Join design relation to current evidence policy | Yes | CI completion |
| Impact-analysis graph | reverse implementation/dependency/constraint plus code index | Bounded multi-source expansion | On demand | Index revision stated |
| Current-state graph | active assertion index | Materialized projection | Yes | Seconds or transaction-bound |
| Historical graph at time | bitemporal version/assertion filters | Query canonical history | Cache selected snapshots | Exact to watermark |
| Historical graph at commit | `CodeSnapshot` plus resolved record/assertion scope | Snapshot-bound traversal | On demand | Exact for captured snapshot |
| Agent context bundle | anchors, graph paths, semantic candidates, summaries | Budgeted retrieval pipeline | Ephemeral/cache | Source watermark included |
| Cross-repository dependency graph | cross-namespace `dependsOn`, `implements`, release manifests | Federated traversal | Optional | Release/build cadence |
| Similarity graph | version embeddings | Approximate nearest neighbors | Disposable | Rebuild on embedding model change |
| Stale-link audit | carry policy, changed fields, target evolution, evidence age | Rule evaluation | Scheduled/materialized findings | Daily or mutation-triggered |
| Orphan audit | missing required outgoing/incoming paths | Schema-aware anti-join | Scheduled findings | Daily or release gate |

Every derived object should include:

```text
viewType, viewSchemaVersion, sourceWatermark, builtAt,
queryScope, authorizationScope, algorithmVersion, sourceAssertionIds
```

A derived view may be cached and embedded, but it must be discardable and reproducible.

---

# 11. Logical-ID and record-version relationship strategy

## 11.1 Comparison of relationship endpoint approaches

| Approach | Historical correctness | Current navigation | Write amplification | Stale-edge risk | Exact as-of reconstruction | Recommendation |
|---|---:|---:|---:|---:|---:|---|
| Stable logical IDs only | Low | Excellent | Low | High/hidden | Low | Reject as sole model |
| Immutable version IDs only | Excellent | Poor | Very high | High through missed copies | Excellent | Specialized archival use only |
| Logical IDs plus resolved versions in edge metadata | High | Excellent | Moderate | Moderate | High | Good alpha baseline |
| Logical and version-level relations as separate authored facts | High | Good | High | High due to divergence | High | Avoid independent duplication |
| Copy all edges to every new version | High if perfect | Good | Very high | Very high operationally | High | Reject |
| Independently versioned relationships | Excellent | Good | Moderate | Low with policy | Excellent | Recommended |
| Versioned assertion records plus materialized current edges | Excellent | Excellent | Moderate | Lowest practical | Excellent | Recommended canonical model |

## 11.2 Explicit carry-forward policy

Each relationship type definition must specify one policy:

| Policy | Meaning | Typical predicates |
|---|---|---|
| `always` | Relation is identity-level and normally continues unless explicitly removed | repository membership, stable ownership, namespace membership |
| `untilInvalidated` | Continue when affected fields did not change and no contradicting event exists | `dependsOn`, `contains`, selected `addresses` |
| `revalidate` | Create successor only after human/agent or rule-based confirmation | `validates`, `implements`, `constrains`, `justifiedBy` |
| `recompute` | Do not copy; regenerate from an authoritative projection or analysis | similarity, call/reference, package dependency, generated coverage |
| `never` | Evidence/event is scoped to exact versions or snapshots and cannot be inherited | test result support, execution-against, review finding, commit binding |

A relationship can also declare a field dependency selector:

```json
{
  "predicate": "validates",
  "carryPolicy": "revalidate",
  "sourceDependsOn": ["steps", "assertions", "fixtures"],
  "targetDependsOn": ["acceptanceCriteria", "scope", "thresholds"]
}
```

If a new version changes only an unrelated description field, the relation may be mechanically continued with `supportStatus=inherited-verified-by-rule`. If a dependent field changed, it becomes `pendingRevalidation` or is closed.

## 11.3 Required relationship states

`status`:

```text
active | pending | superseded | invalidated | disputed | rejected | expired
```

`supportStatus`:

```text
direct | inherited-verified | inherited-unverified |
computed | externally-observed | unsubstantiated
```

A logically current but historically unsupported relationship is represented explicitly as:

```text
status = active
supportStatus = unsubstantiated
```

It remains traversable under permissive modes but is excluded from proof/evidence queries and ranked below supported assertions.

## 11.4 New-version state-transition algorithm

```text
function createVersion(logicalId, baseVersionId, newContent, requestedChanges, actor):
    begin transaction

    logical = lockLogicalRecord(logicalId)
    base = requireCurrentOrExpectedVersion(logical, baseVersionId)
    validateSchema(newContent)

    changedFields = semanticDiff(base.content, newContent)
    next = appendImmutableVersion(
        logicalId = logicalId,
        content = newContent,
        validFrom = requestedChanges.validFrom or now(),
        txFrom = now(),
        revisionReason = requestedChanges.reason,
        actor = actor
    )

    incident = loadActiveAssertionsResolvedTo(base.versionId)

    for oldAssertion in incident:
        rule = relationshipRegistry[oldAssertion.predicate]
        target = resolveOppositeEndpoint(oldAssertion)
        targetCurrent = resolveCurrentVersion(target.logicalId)

        decision = classifyCarryForward(
            rule = rule,
            oldAssertion = oldAssertion,
            changedFields = changedFields,
            targetCurrentVersion = targetCurrent,
            explicitChanges = requestedChanges.relationshipChanges
        )

        if decision == PRESERVE_OLD_ONLY:
            continue

        if decision == CLOSE:
            closeValidInterval(oldAssertion, next.validFrom)
            appendRelationshipEvent("invalidated-or-ended", oldAssertion, actor)
            continue

        if decision == CONTINUE_VERIFIED:
            closeValidInterval(oldAssertion, next.validFrom)
            appendSuccessorAssertion(
                oldAssertion,
                endpointVersion = next.versionId,
                oppositeVersion = targetCurrent.versionId,
                validFrom = next.validFrom,
                supportStatus = "inherited-verified",
                inheritedFrom = oldAssertion.assertionId
            )
            continue

        if decision == CONTINUE_PENDING:
            closeValidInterval(oldAssertion, next.validFrom)
            appendSuccessorAssertion(
                oldAssertion,
                endpointVersion = next.versionId,
                oppositeVersion = targetCurrent.versionId,
                validFrom = next.validFrom,
                status = "pending",
                supportStatus = "inherited-unverified",
                inheritedFrom = oldAssertion.assertionId
            )
            continue

        if decision == RECOMPUTE:
            enqueueProjectionRecompute(rule.projection, logicalId, next.versionId)
            continue

        if decision == REPLACE:
            closeValidInterval(oldAssertion, next.validFrom)
            appendReplacementAssertion(requestedChanges.replacement, supersedes = oldAssertion)

    applyExplicitAddsRemovesAndDisputes(requestedChanges.relationshipChanges)
    enforceEndpointTypesCardinalityAndTemporalRules()
    rejectForbiddenStructuralCycles()
    updateLogicalCurrentPointer(logical, next.versionId)
    appendMutationEventAndProjectionJobs()

    commit transaction
    return next
```

## 11.5 Classification rules for required cases

- **Remains valid for the new version:** append a successor assertion with new resolved endpoint version and `inheritedFromAssertionId`.
- **Must be copied but updated:** close the old interval, create a successor with changed qualifiers/evidence/target version, and set `supersedesAssertionId`.
- **Applied only to the old version:** leave it historical; close valid time only if it had been open-ended.
- **Has been superseded:** set old valid end, append the replacement assertion, and preserve the supersession chain.
- **Newly introduced:** append with `supportStatus=direct` and no inheritance pointer.
- **Target also evolved:** never rewrite the old target version; resolve whether a new segment should point to the target's current version under the carry rule.
- **Logically current but historically unsupported:** store active/unsubstantiated and require an audit finding; do not fabricate evidence.

## 11.6 Query semantics for time

Two distinct historical modes are required:

```text
--valid-at T
```

Returns the corrected model of what was valid at engineering time `T`, using the latest recorded knowledge.

```text
--valid-at T --recorded-at K
```

Returns what the vector CLI believed at knowledge time `K` about engineering time `T`.

Commit-scoped queries use:

```text
--snapshot SNAPSHOT_ID
```

or a resolvable repository/workspace commit selector. They must not infer a multi-repository state from wall-clock time alone.

---

# 12. Relationship vocabulary and schema

## 12.1 Design rules

1. Use a small, governed core vocabulary.
2. Keep broad category separate from precise predicate.
3. Define one canonical direction and generate the inverse.
4. Store source/target logical IDs and exact resolved version IDs.
5. Declare temporal behavior and carry policy per predicate.
6. Declare allowed endpoint types and cardinality.
7. Distinguish designed validation from observed evidence.
8. Distinguish causation from influence, justification, sequence, and association.
9. Mark derived predicates and prohibit users from presenting them as authored truth.
10. Version relationship definitions and validate old assertions under their original schema version.

## 12.2 Core catalog

| Predicate | Category | Canonical direction | Generated inverse | Typical source -> target | Temporal behavior | Carry policy |
|---|---|---|---|---|---|---|
| `contains` | structural | container -> member | `partOf` | Namespace/Repository/Feature -> record | Interval | `untilInvalidated` |
| `decomposes` | structural | whole -> part | `componentOf` | Feature/Requirement/WorkItem -> same/lower-level type | Interval; acyclic in same decomposition scheme | `untilInvalidated` |
| `addresses` | traceability | change/work -> requirement/feature | `addressedBy` | ChangeRequest/WorkItem -> Requirement/Feature | Interval | `revalidate` |
| `tracks` | traceability | work/change -> external issue/request | `trackedBy` | WorkItem/ChangeRequest -> ExternalReference | Interval | `untilInvalidated` |
| `requires` | dependency | dependent -> prerequisite | `requiredBy` | Requirement/Task/Component -> Requirement/Component/Dependency | Interval | `revalidate` |
| `dependsOn` | dependency | consumer -> provider | `dependedOnBy` | Component/Artifact/Repository -> Component/Dependency | Interval or revision-scoped | authored: `revalidate`; computed: `recompute` |
| `constrains` | constraint | constraint -> constrained entity | `constrainedBy` | Requirement/Decision/Policy -> Requirement/Component/Artifact | Interval | `revalidate` |
| `causes` | causation | cause -> effect | `causedBy` | Event/Evidence/Decision -> Event/Change/Failure | Interval/instant; high evidence threshold | `never` or explicit successor |
| `contributesTo` | causation | influence -> outcome | `influencedBy` | Entity/Activity -> Entity/Activity | Interval/instant | `never` or explicit successor |
| `justifiedBy` | justification | decision/claim -> rationale/evidence | `justifies` | Decision/Requirement -> Evidence/Requirement/Decision | Version-scoped | `revalidate` |
| `implements` | implementation | artifact/component/work -> requirement/decision | `implementedBy` | CodeArtifact/Component/WorkItem -> Requirement/Decision | Interval and endpoint-version scoped | `revalidate` |
| `claimsToFulfill` | implementation claim | work/artifact -> requirement | `claimedFulfilledBy` | WorkItem/Artifact -> Requirement | Interval; may be unsupported | `revalidate` |
| `satisfies` | verified fulfillment | evidence-backed artifact/system -> requirement | `satisfiedBy` | Component/Release/Evidence -> Requirement | Evidence- and snapshot-scoped | `never`; create new proof |
| `modifies` | implementation activity | work/commit/activity -> artifact | `modifiedBy` | WorkItem/Commit/Activity -> CodeArtifact | Snapshot/version scoped | `never` |
| `produces` | derivation | activity/work -> artifact/result | `producedBy` | Activity/WorkItem -> Artifact/Result/Evidence | Instant/version scoped | `never` |
| `validates` | validation design | test case/review method -> requirement/claim | `validatedBy` | TestCase/ReviewProcedure -> Requirement/Decision | Interval | `revalidate` |
| `supports` | evidence | evidence/result -> claim/version | `supportedBy` | Result/Evidence/Review -> Requirement/Decision/Assertion | Exact version/snapshot scoped | `never` |
| `contradicts` | evidence | evidence/result -> claim/version | `contradictedBy` | Result/Evidence/Finding -> Requirement/Decision/Assertion | Exact version/snapshot scoped | `never` |
| `evidencedBy` | evidence | assertion/claim -> evidence | `evidenceFor` | Assertion/Claim -> Evidence/Result/Review | Exact claim scoped | `never` |
| `executedAgainst` | execution | run/activity -> code snapshot | `usedByExecution` | ExecutionRun -> CodeSnapshot | Immutable instant | `never` |
| `executes` | execution | run -> test/script/plan version | `executedBy` | ExecutionRun -> TestCase/TestScript | Immutable instant | `never` |
| `reviewOf` | evidence/review | review -> artifact/change/snapshot | `reviewedBy` | Review -> PR/Commit/Snapshot/Artifact | Immutable scope | `never` |
| `committedIn` | Git binding | artifact version/change -> commit | `containsChangeFor` | CodeArtifactVersion/WorkItem -> GitCommitProjection | Immutable | `never` |
| `deployedAs` | release | snapshot/build -> deployment/release | `deploys` | CodeSnapshot/Build -> Deployment | Immutable activity | `never` |
| `derivedFrom` | derivation | derived entity -> source entity | `sourceOf` | Version/Artifact/Commit/Evidence -> Entity | Immutable or interval | `never` |
| `revisionOf` | lineage | version/revision -> prior/general entity | `hasRevision` | RecordVersion -> prior version/logical record | Immutable; acyclic | system-managed |
| `supersedes` | supersession | replacement -> replaced | `supersededBy` | Requirement/Decision/Assertion version -> prior version | Instant plus validity closure; acyclic | `never` |
| `invalidatedBy` | invalidation | claim/entity -> evidence/activity | `invalidates` | Assertion/Decision/Requirement -> Evidence/Activity | Instant/interval closure | `never` |
| `branchedFrom` | Git observation | branch/ref observation -> commit/ref observation | `sourceForBranch` | RefObservation -> Commit/RefObservation | Observed instant | `never` |
| `mergedInto` | Git/workflow | merge activity/branch observation -> target ref/commit | `receivedMergeFrom` | MergeActivity/RefObservation -> RefObservation/Commit | Observed instant | `never` |
| `references` | association | record -> external/internal resource | `referencedBy` | Any -> Any/ExternalReference | Interval | `untilInvalidated` |
| `similarTo` | similarity | version -> version | symmetric | Any version -> compatible version | Derived, model/version scoped | `recompute` |

## 12.3 Edge cardinality and constraints

Cardinality should be expressed in the relationship definition, but most engineering predicates are many-to-many. Enforce only invariants that are semantically stable:

- each `RecordVersion` has exactly one `logicalId`;
- each `ExecutionRun` has exactly one primary `CodeSnapshot`, though a snapshot can contain many repositories;
- each materialized edge maps to exactly one canonical assertion ID;
- one logical record has at most one current version per valid-time branch unless the type explicitly permits alternatives;
- a `supersedes` chain and same-scheme `decomposes` graph must be acyclic;
- a test run must execute a specific test-case/script version;
- a proof-grade `supports` assertion must identify its subject version or assertion and execution snapshot.

Dependencies, influences, and cross-cutting containment can contain cycles. The system should detect and report them rather than rejecting all cycles.

## 12.4 Inverse-edge policy

- Store only the canonical authored direction.
- Generate inverse labels during traversal.
- Materialize reverse adjacency for frequently queried predicates such as `implements`, `validates`, `dependsOn`, `constrains`, and `addresses`.
- Never create a second assertion for an inverse.
- Preserve the same assertion ID, time filters, confidence, and authorization in both directions.

## 12.5 Relationship type definition schema

```json
{
  "predicate": "validates",
  "category": "validation",
  "inverse": "validatedBy",
  "sourceTypes": ["TestCase", "ReviewProcedure"],
  "targetTypes": ["Requirement", "Decision", "Assertion"],
  "cardinality": {"source": "many", "target": "many"},
  "acyclic": false,
  "storageMode": "asserted-and-materialized",
  "temporalMode": "interval",
  "carryPolicy": "revalidate",
  "proofEligible": false,
  "retrievalWeight": 0.90,
  "schemaVersion": "1.0"
}
```

`validates` is not itself proof eligible. A current passing `Result --supports--> RequirementVersion` produced by a matching execution can be proof eligible under a policy.

---

# 13. Git, branch, commit, and code-artifact integration model

## 13.1 Recommended strategy

**[R] Git remains authoritative for source trees, blobs, commits, tags, and parent ancestry.** The vector CLI stores stable external references, selectively cached commit projections, and immutable code/workspace snapshots used by knowledge assertions and evidence.

This avoids two opposite errors:

1. Copying all Git objects and then allowing the copy to drift from Git.
2. Storing only a branch name or file path, which is insufficient to reconstruct an exact historical state.

The knowledge graph should be able to answer a traceability query even when the remote Git host is temporarily unavailable, provided the referenced commit projection and snapshot metadata were retained. It does not need to become a full Git object store.

## 13.2 Identity and canonical keys

A Git OID is meaningful within an object format and repository context. Use:

```text
GitObjectKey = (repositoryId, objectFormat, oid)
```

Examples:

```text
(payments-api, sha1, 1a2b...)
(payments-api, sha256, 9f8e...)
```

Do not use an abbreviated hash as a canonical key. Repository aliases and remote URLs may change; `repositoryId` is the vector CLI logical identity, and each version records authoritative remotes.

## 13.3 Selective commit projection

Project a commit when it is referenced by any of the following:

- an implementation or work item;
- a pull request or review;
- a test/build/deployment run;
- a release or workspace snapshot;
- a decision or requirement baseline;
- a user request to preserve a Git slice.

Minimum projected fields:

```json
{
  "repositoryId": "payments-api",
  "objectFormat": "sha1",
  "oid": "...",
  "treeOid": "...",
  "parentOids": ["..."],
  "authorIdentity": "external-ref-or-redacted",
  "authorTime": "...",
  "committerTime": "...",
  "messageDigest": "sha256:...",
  "messageSummary": "Implement idempotency table",
  "signatureStatus": "verified|unverified|unknown",
  "observedAt": "...",
  "sourceRemote": "origin"
}
```

Store the full message only when policy permits and it contributes useful traceability. Parent OIDs are enough to connect a bounded ancestry projection; Git itself remains the authority for complete reachability.

## 13.4 Branch and tag modeling

A branch is a lightweight movable reference, not an immutable entity [S18]. Model it as:

```text
ExternalRef: refs/heads/feature/idempotency
RefObservation:
  refName
  targetCommitOid
  observedAt
  sourceRepository
  observationMethod
  actor or webhook ID
```

A branch's lifecycle is a sequence of observations and workflow activities:

```text
created -> advanced -> force-moved -> merged -> deleted
```

The branch name can remain an external reference record; the observations are immutable. A tag should also be observed, because tags can be moved or deleted even when policy treats them as stable. Annotated tag object identity and peeled commit identity should be distinguished.

## 13.5 Code-artifact identity

A path is a locator, not a durable identity. A code artifact version should store:

```text
repositoryId
commitOid or snapshotId
path
blobOid when applicable
symbolId when applicable
language/indexer identity
contentDigest
artifactKind
```

A logical `CodeArtifact` can persist across renames, moves, or refactors only when continuity is explicitly asserted. Continuity evidence can include:

- exact blob continuity;
- Git similarity/rename detection and its score;
- SCIP symbol identity at both revisions;
- explicit refactor metadata;
- review or human confirmation.

Because Git computes rename relationships heuristically during diff operations rather than storing rename identity as a first-class object, the graph must preserve method and confidence [S22]. A split or merge should create new artifact logical identities connected by `derivedFrom`, not force a false one-to-one identity.

## 13.6 Workspace and multi-repository snapshots

A single commit is insufficient when:

- a feature spans repositories;
- a shared library is checked out at a local override;
- submodules are present;
- generated files differ from the committed tree;
- tests run with staged or unstaged changes;
- configuration and toolchain affect behavior.

Use a `CodeSnapshot` or `WorkspaceSnapshot` as the execution subject. It contains all participating repository revisions and any deviations from committed trees.

For each repository:

```text
base commit OID
committed tree OID
index tree OID, if different
canonical patch digest for tracked changes
untracked manifest and content digests, if included
submodule gitlink OIDs
sparse-checkout or partial-clone constraints, if material
```

At the snapshot level:

```text
configuration digest
dependency lockfile digests
container/image digests
toolchain digest
environment variables allowlist digest
secrets excluded/redacted marker
capture tool and version
time and actor
```

SLSA provenance and in-toto statements provide established patterns for binding artifacts to immutable digests and recording how they were produced [S24-S26].

## 13.7 Git complication matrix

| Complication | Correct graph treatment | Incorrect inference to avoid |
|---|---|---|
| Rebase | New commits with new OIDs; optionally relate old/new through qualified `patchEquivalentTo` or `derivedFrom` | Treat rebased commits as the same immutable commit |
| Force push | New `RefObservation` showing ref moved, including non-fast-forward classification | Rewrite previous branch observations |
| Squash merge | Record resulting commit and PR/review activity; link constituent commits as inputs or related changes, not parents unless Git says so | Invent parent ancestry from squashed commits |
| Cherry-pick | New commit with distinct OID; store qualified patch/derivation relation when detected or declared | Treat cherry-picked commit as the original commit |
| Merge commit | Preserve all Git parent OIDs and merge activity | Collapse to first-parent ancestry for all questions |
| File rename/move | New artifact version or successor identity; store evidence and confidence | Assume path is stable identity or rename is certain |
| Split/merged file or symbol | New logical artifacts plus `derivedFrom` fractions/qualifiers | Force one artifact identity through a many-to-many refactor |
| Generated files | Mark generator, source inputs, generated status, and digest; normally trace source templates rather than every generated symbol | Treat generated output as independently authored rationale |
| Monorepo | Repository plus component/path scopes; one commit may affect many components | Equate repository with one deployable application |
| Submodules | Capture superproject gitlink OID and submodule repository/commit identity [S23] | Infer submodule state from branch name |
| Shared library | Explicit cross-namespace dependency and release/snapshot version | Duplicate the shared library as local records in every consumer |
| Multiple repositories | Workspace/release manifest containing every participating commit | Use one repository commit as the entire feature state |
| Uncommitted validation | Snapshot committed tree plus patch/index/untracked digests | Claim the result applies to the base commit |
| Dirty working tree | Label result as applying to snapshot, not commit; optionally reproduce and later promote evidence | Attach passing result directly to `HEAD` |
| Ephemeral CI environment | Capture runner image, toolchain, config, dependency locks, relevant service versions, and run ID | Rely on an environment name such as `ubuntu-latest` |
| Shallow/partial clone | Record incomplete ancestry capability and fetch provenance | Treat absence of a parent in the local cache as no parent |
| Replaced/grafted history | Record repository configuration and distinguish official object graph from local view | Present local replacement graph as canonical Git ancestry |
| Deleted remote repository | Preserve commit/snapshot projection and last-known authority metadata | Delete traceability records because the remote disappeared |

Official Git documentation confirms the key mechanics: rebasing replays changes into new commits, force push updates refs outside fast-forward rules, cherry-pick applies an existing change as a new commit, and submodules record an exact commit through a gitlink [S19-S23].

## 13.8 Pull requests and reviews

A pull request is not merely a branch pair. It is an evidence-bearing workflow entity with changing heads, comments, checks, approvals, requested changes, and eventual merge/closure. Store:

- external PR identity and repository;
- base/head ref observations and exact commit OIDs at relevant events;
- review rounds and reviewers/agents;
- findings, approvals, and policy checks;
- merge strategy and resulting commit(s);
- links to requirements, decisions, work items, and snapshots.

A review approval applies to the reviewed snapshot, not automatically to subsequent commits. If the head changes, the approval's applicability follows repository policy and must be represented explicitly.

## 13.9 Minimum Git information required

For reliable traceability without unnecessary duplication, retain:

1. Repository logical identity, host, canonical remotes, and object format.
2. Full immutable OID for every referenced commit/tree/blob/tag object.
3. Tree OID and parent OIDs for referenced commits.
4. Timestamped observations for mutable branches/tags when they matter.
5. Exact artifact locator at a commit or snapshot: path, blob/content digest, and optional symbol ID.
6. Workspace/release snapshot manifests for multi-repository, dirty, generated, or environment-sensitive work.
7. PR/review/build/test/deployment external IDs plus the exact snapshot they evaluated.
8. Configuration, dependency, toolchain, and environment digests needed to interpret evidence.
9. Signature/attestation identity and verification state where trust matters.
10. Provenance of ingestion: source, observed time, importer version, and completeness limits.

Do **not** ingest by default:

- every commit in every repository;
- all blobs and source text;
- every branch movement forever when no record references it;
- full symbol graphs for all revisions;
- raw CI logs without retention or relevance policy.

---

# 14. Hybrid semantic and graph retrieval model

## 14.1 Retrieval principle

Graph structure and embeddings solve different problems:

- Graph assertions answer explicit, deterministic, auditable relationships.
- Embeddings find conceptually similar or lexically divergent records, including missing-link candidates.
- Code indexes and static analysis find revision-scoped implementation relationships.
- Temporal and snapshot filters decide which versions and evidence are applicable.

The recommended retrieval pipeline uses semantic search to propose seeds or missing context, then graph structure to organize, constrain, and explain the result. KG2RAG follows a related semantic-seed then graph-expansion pattern; HippoRAG and GraphRAG demonstrate graph-based ranking and community summaries, although their published gains are benchmark-specific [S28-S30].

## 14.2 End-to-end pipeline

### Step 1: Parse intent and establish scope

Classify the request into one or more modes:

```text
current navigation
historical reconstruction
causal explanation
impact analysis
validation/evidence
cross-repository lookup
semantic discovery
```

Extract anchors and constraints:

```text
namespace, repository, logicalId, versionId, file, symbol,
commit, snapshot, task, time, predicate set, status, token budget
```

### Step 2: Resolve exact anchors

Prefer deterministic resolution in this order:

1. explicit logical/version/assertion/snapshot ID;
2. exact Git repository/OID/path/symbol locator;
3. exact alias or external-reference match;
4. typed metadata/filter match;
5. semantic search.

### Step 3: Select applicable versions

- Current query: resolve active logical records and active assertions.
- Historical time: apply valid and transaction intervals.
- Commit query: resolve the relevant repository/workspace snapshot.
- Evidence query: require exact subject versions and execution snapshot.

### Step 4: Retrieve semantic seeds

Search immutable version embeddings, not only current logical summaries. Apply hard filters before or immediately after approximate nearest-neighbor search:

```text
allowed namespaces
authorized records
record types
valid/transaction time or snapshot compatibility
status and lifecycle
embedding model version
```

### Step 5: Bounded graph expansion

Expand from exact anchors and top semantic seeds with a policy such as:

```text
maximum depth: 2 by default, 3 for causal chains
maximum nodes: 60 before compression
maximum paths per endpoint: 3
maximum cross-namespace transitions: 2
allowed predicate templates by intent
stop at low-confidence or expired assertions unless requested
```

Expansion is relation-aware. A validation query does not freely traverse `similarTo`; an impact query may use `dependsOn` and code-index candidates but should not traverse arbitrary association edges.

### Step 6: Rerank records and paths

A starting scoring hypothesis is:

```text
score =
    0.42 * semanticSimilarity
  + 0.22 * graphPathScore
  + 0.12 * predicateIntentMatch
  + 0.10 * temporalApplicability
  + 0.08 * assertionConfidence
  + 0.06 * freshnessOrCurrentness
```

**[V] These weights are not established facts.** Benchmark them by query class. For an exact traceability query, graph and temporal terms should dominate; for missing-link discovery, semantic similarity should dominate.

A path score can be computed as:

```text
pathScore = product(edgeWeight[predicate] * confidence * temporalFactor)
            * depthDecay^(hopCount - 1)
            * sourceAuthorityFactor
```

Suggested initial `depthDecay` is 0.72. Strong evidence predicates can have weights near 1.0; `relatedTo` and derived similarity should be much lower.

### Step 7: Deduplicate and resolve identity

- Group results by namespace-qualified logical ID.
- Select the applicable version for the query scope.
- Preserve multiple versions only when comparison/history is requested.
- Merge duplicate paths that rely on the same assertion sequence.
- Prefer the shortest well-supported path, not merely the shortest path.
- Identify proxies/aliases and show one canonical record.

### Step 8: Compress context

Generate a context bundle rather than dumping nodes. It should contain:

1. the anchor and requested task;
2. current requirements and decisions with relevant excerpts;
3. shortest supported rationale/causal paths;
4. implementation and dependency impact;
5. qualifying tests/evidence;
6. stale, disputed, or missing links;
7. a small section of semantic-only candidates;
8. source assertion IDs and retrieval reasons.

### Step 9: Explain retrieval

Every included item should carry a compact reason:

```text
includedBecause:
  direct assertion validates (rel-7f2a)
  1-hop reverse implementation path
  same snapshot as failing run
  semantic-only candidate, similarity 0.83
```

This allows the agent and user to distinguish fact from retrieval inference.

## 14.3 Embedding content

Each immutable record version's canonical embedding text should include only information intrinsic to that version:

- type and namespace;
- title and normalized aliases;
- structured fields rendered with labels;
- narrative description;
- acceptance criteria or decision rationale;
- selected tags and domain terms;
- status when semantically meaningful;
- external identifiers useful for retrieval;
- code signature/documentation for a code artifact when policy permits.

Do not embed:

- a full mutable neighborhood;
- current test status that can change independently;
- all incoming/outgoing relation text;
- hidden or unauthorized neighbor content;
- raw IDs without human-readable labels unless exact-ID retrieval benefits.

## 14.4 Relationship-aware derived retrieval documents

Graph context can improve semantic retrieval without contaminating canonical record embeddings. Build disposable documents such as:

```text
Requirement REQ-101 is implemented by PaymentMiddleware,
validated by TC-41, constrained by ADR-18,
and currently has passing evidence from run TR-101 against snapshot S-C9.
```

Each derived document must record:

```text
sourceAssertionIds
sourceVersionIds
sourceWatermark
valid/transaction scope
embedding model/version
algorithm version
```

When any source assertion changes, invalidate or rebuild the document. It is a retrieval accelerator, never proof of the relationship.

## 14.5 Multi-hop and causal retrieval

Use typed path templates rather than unconstrained breadth-first search.

**Why path:**

```text
Artifact <-implements- Requirement <-addresses- ChangeRequest
Artifact <-constrainedBy- Decision -justifiedBy-> Evidence
```

**Impact path:**

```text
Requirement <-implements- Artifact <-dependsOnBy- Consumer
Requirement -constrains-> Component <-dependsOnBy- Component
Artifact <-referencedBy(code-index)- Symbol/Module
```

**Proof path:**

```text
Requirement <-validates- TestCase <-executes- ExecutionRun
ExecutionRun -executedAgainst-> Snapshot
Result -supports-> RequirementVersion
```

**Invalidation path:**

```text
Evidence -contradicts-> DecisionVersion
ReplacementDecision -supersedes-> DecisionVersion
```

Causal retrieval should label relation strength and should not convert temporal sequence or semantic similarity into causation.

## 14.6 Historical and commit-scoped retrieval

Historical retrieval is performed before semantic ranking:

1. resolve applicable record versions and assertions;
2. restrict embedding candidates to those versions or compatible intervals;
3. perform graph expansion within the same historical scope;
4. optionally include a separately labeled modern retrospective section.

For commit scope, first resolve the `CodeSnapshot`. A commit in one repository may identify only part of the workspace; the query must state whether it wants repository-local truth or a recorded multi-repository snapshot.

## 14.7 Temporal, confidence, and relationship weighting

Temporal weighting should distinguish:

- applicability: binary or near-binary eligibility;
- freshness: a ranking preference only when newer evidence is genuinely preferable;
- staleness policy: domain-specific expiration, not generic age decay.

A four-year-old architecture decision may remain fully current. A two-day-old test result may be stale if the code changed. Therefore, freshness cannot replace snapshot/version matching.

Confidence applies to assertions, not facts that are exact by construction. An observed Git OID can have confidence 1.0 if verified; an inferred file rename may have 0.78 and method metadata. Confidence should never repair a version mismatch.

## 14.8 Agent-specific context budgets

A provisional coding-agent budget allocation:

| Context class | Share | Content |
|---|---:|---|
| Target code/task | 30% | selected code artifact, task, diff/snapshot summary |
| Requirements and decisions | 20% | applicable acceptance criteria, constraints, rationale |
| Tests and evidence | 20% | test design, latest qualifying results, gaps |
| Dependencies and impact | 15% | consumers, providers, interfaces, cross-repo effects |
| History | 10% | recent relevant versions, supersession, prior failures |
| Uncertainty | 5% | stale links, semantic-only candidates, disputes |

**[V]** Adapt quotas by agent role. A test-generation agent needs a larger evidence budget; an architecture-review agent needs more decisions and cross-repository dependencies.

## 14.9 Duplicate suppression and context compression

Compression methods:

- collapse unchanged version fields and show semantic diffs;
- summarize repeated paths through one intermediary;
- group test runs by test case and snapshot compatibility;
- show only the latest qualifying pass plus the latest relevant failure, unless history is requested;
- collapse strongly connected dependency components;
- summarize large task trees with completed subtree counts;
- include full text only for top-ranked records; provide title/reason for the remainder;
- remove materialized inverse duplicates;
- retain assertion IDs so detail can be fetched on demand.

## 14.10 Retrieval safety and authorization

Authorization must be applied before semantic expansion and before derived summaries are created. A path cannot reveal the existence, title, or embedding-derived similarity of an inaccessible record. Cross-namespace traversals should propagate the intersection of permissions and report a redacted boundary rather than silently skipping it when that omission could distort the answer.

Embedding indexes and cached context bundles must be partitioned or filtered by authorization scope. Deletion and access revocation require index tombstones and cache invalidation.

---

# 15. Example graph and query walkthroughs

## 15.1 Worked scenario

The example spans two product repositories and one shared library:

```text
Namespace payments-api   -> repository payments-api
Namespace checkout-ui    -> repository checkout-ui
Namespace shared-auth    -> repository auth-lib
```

### Originating request and feature

`CR-17`: Customers are occasionally charged twice when a payment retry crosses a process restart.

`F-PAY-IDEMP`: Durable payment idempotency across retries and failover.

```text
CR-17 --addresses--> F-PAY-IDEMP
```

### Requirement evolution

`REQ-101 v1`, valid 2026-05-01 through 2026-06-14:

```text
The payments API shall reject a duplicate merchant idempotency key
for 24 hours across process restarts.
```

`REQ-101 v2`, valid from 2026-06-15:

```text
The payments API shall reject a duplicate idempotency key within the
same merchant scope for 72 hours across process and regional failover.
```

The same logical identity is retained because the enduring requirement is durable payment idempotency, but the acceptance scope changed materially.

### Decision evolution

`ADR-12 v1`: use a Redis distributed lock with 24-hour TTL.

`ADR-18 v1`: use a database-backed idempotency record with a merchant-scoped unique key and 72-hour retention. It supersedes `ADR-12 v1` after evidence showed loss of protection during a failover scenario.

### Work hierarchy

```text
W-200 Implement durable idempotency
  W-201 Add schema migration
  W-202 Implement middleware and repository
    W-202a Add merchant scope
    W-202b Handle conflict response
  W-203 Add failover and retry tests
  W-204 Update checkout client request key
```

`W-204` belongs to `checkout-ui`; the other implementation work is in `payments-api`.

### Code artifacts and Git

```text
CA-31 PaymentIdempotencyMiddleware
  v1 locator: payments-api@C6:src/payments/RetryGuard.cs
  v2 locator: payments-api@C9:src/idempotency/PaymentIdempotencyMiddleware.cs

CA-52 IdempotencyRepository
  payments-api@C9:src/idempotency/IdempotencyRepository.cs

CA-71 CheckoutPaymentClient
  checkout-ui@U4:src/api/payments.ts

CA-88 MerchantIdentity
  shared-auth@A3:src/merchant/identity.ts
```

The rename from `RetryGuard.cs` to `PaymentIdempotencyMiddleware.cs` is supported by explicit refactor metadata and a high-similarity Git diff. It is recorded as artifact continuity with method and confidence, not assumed from path alone.

### Test design and executions

`TC-41 v1`: repeated retry on one process validates `REQ-101 v1`.

`TC-41 v2`: repeated retry across restart and regional failover, scoped by merchant, validates `REQ-101 v2`.

Runs:

| Run | Test version | Snapshot | Outcome | Applicability |
|---|---|---|---|---|
| `TR-89` | `TC-41 v1` | committed `C6` | Fail | Evidence against `ADR-12 v1` and implementation at `C6` |
| `TR-93` | `TC-41 v2` | base `C7` plus uncommitted patch `P1` | Pass | Evidence for dirty snapshot only, not commit `C7` |
| `TR-97` | `TC-41 v2` | committed `C8` | Skipped | No proof; environment unavailable |
| `TR-101` | `TC-41 v2` | workspace `payments C9`, `checkout U4`, `auth A3` | Pass | Current qualifying evidence for `REQ-101 v2` |

### Review

`RV-22` reviewed workspace snapshot `S-C9-U4-A3` and approved the changed database constraints and client request-key behavior. The approval is bound to that exact snapshot.

### Causal conflict

`E-14` is a failover test result showing Redis state unavailable in the recovery region. It contradicts `ADR-12 v1`'s assumption that the lock is durable across the required failure boundary.

A separate operational concern `E-16` warns that a database uniqueness constraint may create write contention. It does not invalidate `ADR-18`; it constrains rollout and motivates monitoring. The graph retains both pieces of evidence rather than forcing a single unqualified causal conclusion.

## 15.2 Canonical assertion slice

```text
CR-17 v1 --addresses--> F-PAY-IDEMP v1
F-PAY-IDEMP v1 --decomposes--> REQ-101 v1          [closed 2026-06-15]
F-PAY-IDEMP v1 --decomposes--> REQ-101 v2          [active]

REQ-101 v1 --constrains--> ADR-12 v1               [closed]
ADR-12 v1 --justifiedBy--> Assumption A-7           [historical]
ADR-12 v1 --constrains--> CA-31 v1                  [closed]
CA-31 v1 --implements--> REQ-101 v1                [closed]
TC-41 v1 --validates--> REQ-101 v1                 [historical]

TR-89 --executes--> TC-41 v1
TR-89 --executedAgainst--> S-C6
TR-89-FAIL --contradicts--> ADR-12 v1
E-14 --invalidates--> Assumption A-7

ADR-18 v1 --supersedes--> ADR-12 v1
ADR-18 v1 --justifiedBy--> E-14
ADR-18 v1 --constrains--> CA-31 v2
ADR-18 v1 --constrains--> CA-52 v1

CA-31 v2 --implements--> REQ-101 v2
CA-52 v1 --implements--> REQ-101 v2
CA-71 v2 --implements--> REQ-101 v2
CA-71 v2 --dependsOn--> CA-88 v3

TC-41 v2 --validates--> REQ-101 v2
TR-93 --executes--> TC-41 v2
TR-93 --executedAgainst--> S-C7-P1
TR-93-PASS --supports--> REQ-101 v2                 [snapshot S-C7-P1 only]

TR-101 --executes--> TC-41 v2
TR-101 --executedAgainst--> S-C9-U4-A3
TR-101-PASS --supports--> REQ-101 v2                [current qualifying proof]
RV-22 --reviewOf--> S-C9-U4-A3
RV-22-APPROVAL --supports--> ADR-18 v1
```

## 15.3 Current-state view

A current query collapses logical identities to applicable versions and excludes closed assertions by default:

```text
CR-17 -> F-PAY-IDEMP -> REQ-101 v2
REQ-101 v2 <-implements- CA-31 v2, CA-52 v1, CA-71 v2
REQ-101 v2 <-validates- TC-41 v2
REQ-101 v2 <-supports- TR-101-PASS
ADR-18 v1 -> constrains CA-31 v2 and CA-52 v1
CA-71 v2 -> dependsOn CA-88 v3
```

The current view may also display warnings:

```text
E-16: rollout contention concern, active
TR-93-PASS: non-current proof, applies only to dirty snapshot S-C7-P1
TR-97: skipped, no proof
```

## 15.4 Historical view at commit C6

A repository-local query at `payments-api@C6` resolves snapshot `S-C6`:

```text
REQ-101 v1 active
ADR-12 v1 active before invalidation became effective
CA-31 v1 at src/payments/RetryGuard.cs
TC-41 v1 applicable
TR-89 failed against exact snapshot S-C6
E-14 contradicted the durability assumption
```

The query does not show `ADR-18` or `REQ-101 v2` as if they existed at that commit. It may optionally provide a separately labeled retrospective note that later evidence led to supersession.

## 15.5 Historical view as believed before correction

Suppose `E-14` actually occurred on 2026-06-10 but was ingested on 2026-06-12 and its applicability was corrected on 2026-06-16.

```text
--valid-at 2026-06-10 --recorded-at 2026-06-11
```

returns the belief before the result was known.

```text
--valid-at 2026-06-10 --recorded-at 2026-06-17
```

returns the retrospectively corrected historical model, including that the evidence applied on June 10. This is why valid time and transaction time cannot be collapsed.

## 15.6 Illustrative CLI query vocabulary

The following command forms are proposed query plans, not claims about the vector CLI's existing syntax:

```text
vector graph resolve <selector>
vector graph traverse <selector> --out <predicates> --in <predicates>
vector graph paths <from> <to> --template <path-template>
vector graph snapshot --valid-at <time> [--recorded-at <time>]
vector graph snapshot --code-snapshot <id>
vector graph diff <version-a> <version-b> --include-relationships
vector graph audit <rule>
vector search <query> --type <types> --namespace <scope>
vector context <selector> --intent <intent> --budget <tokens>
```

## 15.7 Required query workload plans

### 1. Show all requirements associated with feature X

```text
resolve Feature X
traverse active `decomposes|contains` paths to Requirement
include inherited/shared requirements only through explicit assertions
collapse by logicalId; select current versions
```

Correctness guard: do not infer feature membership from semantic similarity. Return semantic candidates separately.

### 2. What tests validate requirement Y?

```text
resolve applicable RequirementVersion Y
reverse traverse active `validates` from TestCaseVersion
optionally join ExecutionRun -> Result for evidence status
```

Return separate columns for test design, latest qualifying pass, latest relevant failure, skipped status, and stale evidence.

### 3. Why was decision D made?

```text
resolve DecisionVersion D
traverse `justifiedBy|influencedBy|addresses|constrainedBy`
find shortest supported paths back to requirement/change request/evidence
```

Do not replace explicit rationale with semantically similar records.

### 4. Which evidence supported decision D at the time it was made?

```text
resolve DecisionVersion D and its decision valid-from time
traverse `justifiedBy|supportedBy`
filter evidence/assertion intervals to valid time and recorded-at policy
require evidence existed or was declared retrospectively
```

The response should distinguish contemporaneous evidence from later retrospective evidence.

### 5. What changed between versions 3 and 7 of requirement R?

```text
resolve R version 3 and version 7
diff normalized structured content and narrative fields
summarize intermediate revisions and reasons
```

Use semantic diff for reordered text but preserve exact field-level changes.

### 6. Which relationships changed between those versions?

```text
collect assertions incident to R-v3 and R-v7
compare predicate, opposite logicalId/versionId, qualifiers, status, validity,
evidence, confidence, and inheritance lineage
classify added, removed, continued, retargeted, revalidated, and unsupported
```

### 7. What code existed when test T ran?

```text
resolve ExecutionRun T
traverse `executedAgainst` to CodeSnapshot
list repository commit/tree OIDs, dirty patch/index/untracked digests,
configuration, toolchain, and environment
```

Never answer using the current branch head.

### 8. Which test results apply to commit C?

```text
resolve repository commit key
find CodeSnapshots containing exact C with no unrepresented dirty delta
reverse traverse `executedAgainst` to runs and results
apply test/result validity and environment policy
```

Results from a dirty snapshot based on C do not apply to C unless the query explicitly includes derived snapshots.

### 9. Which requirements lack passing validation evidence?

```text
select active RequirementVersions in scope
anti-join proof-eligible Result `supports` assertions
require result snapshot/version/environment/freshness compatibility
report whether test design exists but evidence is absent/stale/skipped/failing
```

### 10. Which tasks claim to fulfill a requirement but produced no identifiable artifact?

```text
select active/completed WorkItems with `claimsToFulfill|addresses` Requirement
anti-join `produces|modifies|committedIn` paths to artifact or snapshot
exclude explicitly non-code work kinds if policy permits
```

### 11. Which code artifacts may be affected if requirement R changes?

```text
seed R
reverse traverse `implements|constrainedBy`
expand downstream `dependedOnBy|requiredBy` and revision-scoped code-index references
add semantic artifact candidates separately
rank by supported path, changed-field overlap, and graph distance
```

### 12. Which decisions constrain module M?

```text
resolve Module/Component/Artifact M at query snapshot
reverse traverse active `constrains`
include inherited constraints through component containment when explicitly configured
```

### 13. Which unresolved change requests affect repository A?

```text
select ChangeRequest status not in resolved/closed/rejected
traverse `addresses` to requirement/feature/work
then `implements|modifies|partOf` to Repository A
limit to active assertions and authorized namespaces
```

### 14. Which abandoned tasks left code, branches, decisions, or tests behind?

```text
select WorkItem status abandoned/cancelled
traverse `produces|modifies|committedIn|associatedBranch|generatedDecision|generatedTest`
compare outputs with merged/current/reverted/deleted state
report surviving and orphaned artifacts separately
```

Branch deletion does not erase its observed commits or work products.

### 15. What is the complete causal chain from an originating request to deployed code?

```text
resolve ChangeRequest
path template:
  addresses -> Feature/Requirement
  constrains/justifiedBy -> Decision
  addresses/decomposes -> WorkItem
  implements/modifies/produces -> Artifact/Snapshot
  committedIn/builtAs/deployedAs -> Commit/Build/Deployment
return K supported paths with evidence and temporal order
```

"Complete" means complete under the declared predicate template and source watermark, not proof that no undocumented cause existed.

### 16. Which current relationships were inherited from older record versions?

```text
select active assertions where inheritedFromAssertionId is not null
follow inheritance chain
return original assertion, each revalidation, changed qualifiers, and supportStatus
```

### 17. Which current relationships may be stale?

```text
select active/pending assertions
flag when:
  endpoint has newer version and no successor/revalidation
  dependent fields changed
  target is superseded/invalidated
  evidence freshness policy failed
  computed projection watermark is behind
  external reference no longer resolves
```

### 18. What shared-library changes affect multiple repositories?

```text
resolve shared Component/Artifact versions or release
reverse traverse cross-namespace `dependsOn|requiredBy`
join consumer snapshots, version ranges, lockfiles, and implementing requirements
group by consuming repository and deployment/release state
```

### 19. What context should an agent receive before modifying file F?

```text
resolve F at working snapshot
retrieve:
  owning component/repository and active work item
  implemented/constrained requirements and decisions
  reverse dependencies and code-index references
  tests and latest qualifying results
  recent relevant changes/reviews
  unresolved/stale assertions
  top semantic-only candidates
compress to role-specific budget
```

### 20. What is the smallest sufficient context bundle for task T?

```text
start with task T and explicit acceptance criteria
add mandatory one-hop requirements/decisions/artifacts
iteratively add highest marginal-utility path until coverage constraints are met:
  every acceptance criterion covered
  every modified artifact has governing requirement or explicit gap
  every high-risk dependency represented
  at least one test/evidence status per requirement
stop at token budget; report omitted risks
```

This is a constrained optimization problem, not simply a fixed-depth traversal.

### 21. Reconstruct the knowledge graph as of a specified timestamp

```text
filter RecordVersions and RelationshipAssertions by valid interval
choose latest transaction version by default
or add `--recorded-at` to reconstruct contemporaneous belief
rebuild current-edge view at the chosen bitemporal cut
```

### 22. Reconstruct the graph as of a specified Git commit

```text
resolve repository-local commit or a CodeSnapshot containing it
select artifact versions at that snapshot
resolve knowledge assertions explicitly bound to the snapshot or valid baseline
for multi-repo questions, require a workspace/release manifest
```

A Git commit cannot by itself timestamp every conceptual record exactly; the system should expose the mapping assumptions.

### 23. Find semantically related decisions that are not explicitly connected

```text
embed/search DecisionVersions using D as query
exclude same logicalId and any decision reachable through explicit selected predicates
filter by scope/time/type
return candidates labeled `semantic-only` with similarity and shared terms
```

Optionally create a proposed `relatedTo` assertion only after explicit agent/human acceptance.

### 24. Explain why two apparently conflicting requirements coexist

```text
resolve both RequirementVersions
compare scope qualifiers, namespace, actors/stakeholders, valid intervals,
precedence, exceptions, supersession, and constraining decisions
retrieve explicit conflict/dispute assertions and rationale
```

Possible explanations include different environments, personas, jurisdictions, components, time periods, or unresolved contradiction. Do not force reconciliation when the graph lacks evidence.

### 25. Identify decisions or requirements invalidated by later evidence

```text
select Evidence/Result/Finding with `contradicts|invalidates`
follow to DecisionVersion/RequirementVersion/Assertion
require evidence valid/observed after the claim's creation unless retrospective
report whether replacement/supersession occurred and whether current descendants remain exposed
```

## 15.8 Example agent answers

### Why am I changing this?

> `PaymentIdempotencyMiddleware` is being changed by work item `W-202` to satisfy `REQ-101 v2`, which expanded duplicate-key protection from 24 to 72 hours, added merchant scope, and required regional failover. `ADR-18` selected a database-backed uniqueness record after run `TR-89` showed that the prior Redis-lock design did not survive the required failover boundary. The current change also requires `checkout-ui` work item `W-204` and shared merchant identity version `A3`.

### What could this break?

> Confirmed graph paths identify the checkout client, payment conflict-response API, database migration, and shared merchant identity library. Revision-scoped code-index candidates identify two additional callers that are not yet explicitly linked; they should be reviewed but are not asserted dependencies. The main operational risk is write contention described by `E-16`.

### Which tests prove this is correct?

> `TC-41 v2` is designed to validate `REQ-101 v2`. Run `TR-101` passed against workspace snapshot `S-C9-U4-A3` and supports the current requirement version. `TR-93` also passed, but only against an uncommitted snapshot based on `C7`; it is historical development evidence, not proof for commit `C7`. `TR-97` was skipped and supplies no proof.

### What was true at commit C6?

> At `payments-api@C6`, `REQ-101 v1` and `ADR-12 v1` governed the implementation in `RetryGuard.cs`. `TR-89` failed against the exact `C6` snapshot and produced evidence that later invalidated the Redis failover assumption. The 72-hour merchant-scoped requirement and database-backed decision were not yet current.

### Which context is relevant but not explicitly connected?

> Semantic retrieval found a prior decision in another service concerning regional uniqueness and a test strategy for failover recovery. Neither is connected to this feature. They are included as semantic-only candidates, with no causal or implementation claim, because their rationale and failure mode closely match the current change.

---

# 16. Failure modes and mitigations

## 16.1 Systemic failure-mode register

| Failure mode | Consequence | Detection | Mitigation |
|---|---|---|---|
| Edge/assertion explosion | Storage growth, slow traversals, context noise | Assertion count per entity/predicate/version; high-degree alerts | Reify only consequential relations; compact closed intervals; retention for raw runs; use activity nodes for N-ary facts; materialize bounded current indexes |
| Blind relationship copying | Old evidence or semantics appears current | Inheritance audit and version-change simulation | Mandatory predicate carry policies; no default `copy-all`; field dependency selectors |
| Stale inherited relationship | Agent acts on outdated implementation/test/dependency | Target-version drift, changed-field overlap, expired evidence | `pendingRevalidation`, scheduled stale-link audit, mutation-triggered checks |
| Missing inherited relationship | False orphaning and lost context | Compare eligible predecessor/successor neighborhoods | Transactional version algorithm; inheritance precision/recall tests; repair command |
| Historical ambiguity | Cannot determine which endpoint version applied | Assertions missing version IDs or time intervals | Require resolved endpoint versions for authored links; migrate legacy edges with explicit uncertainty |
| Time-axis confusion | Incorrect as-of answers | Schema linter for ambiguous timestamps; contradictory snapshot tests | Separate `valid`, `transaction`, `observed`, and `executed` fields; explicit query modes |
| Overloaded relationship semantics | `validates` or `relatedTo` means incompatible things | Predicate usage distribution and endpoint-shape audit | Governed vocabulary, domain definitions, subtype qualifiers, lint generic edges |
| False causality | Temporal predecessor presented as cause | Causal assertions without evidence/actor | Distinguish `causes`, `contributesTo`, `informedBy`, `precedes`; require support for strong causation |
| Structural cycles | Infinite hierarchy expansion and ambiguous ownership | Incremental cycle check and SCC analysis | Reject cycles for declared acyclic predicates; show shared nodes as references |
| Legitimate dependency cycles rejected | Loss of accurate architecture | Schema rule mismatch | Permit cycles in dependency/influence predicates; summarize SCCs and flag risk |
| Excessive schema rigidity | Teams bypass graph or misuse generic metadata | High validation failure/bypass rate | Versioned extensions, experimental namespaces, migration tooling |
| Excessive flexibility | Inconsistent types and unqueryable edge labels | Vocabulary entropy and unknown-predicate rate | Closed core vocabulary, registry, JSON Schema, linting and normalization |
| Duplicate logical records | Split history, repeated context, conflicting current truth | Alias/content/authority match, duplicate candidates | Namespace-qualified IDs, authority keys, merge/alias operation preserving provenance |
| Conflicting sources of truth | Current state differs among graph, Git, CI, tracker | Authority reconciliation jobs | Declare authority by field/type; store observations and disputes; never overwrite external immutable facts |
| Projection lag | Fast current query disagrees with canonical assertions | Watermark comparison, canary query against canonical store | Idempotent projection log, monotonic transaction IDs, rebuild and verify commands |
| Unbounded traversal | Latency and context blowup | Node/path budget metrics | Intent-specific path templates, maximum depth/nodes, edge weights, stop predicates |
| High-degree hub domination | Generic repository/person/tag overwhelms relevance | Hub degree and contribution metrics | Degree normalization, hub stop rules, per-type quotas, omit administrative nodes |
| Embedding drift | Similarity behavior changes silently | Benchmark by embedding model/version | Immutable embedding metadata, dual-index migration, rebuild derived summaries |
| Stale neighborhood embeddings | Old links remain semantically encoded | Source-watermark mismatch | Keep live relations out of canonical embeddings; invalidate derived relationship documents |
| Semantic candidate promoted to fact | Hallucinated trace link becomes authoritative | Missing assertion author/evidence | Explicit proposal/accept workflow; `semantic-only` label; no auto-authoring by retrieval |
| Evidence overgeneralization | Pass against one snapshot claimed for another | Subject/snapshot compatibility checks | Exact version and snapshot binding; proof policy; no result carry-forward |
| Dirty-tree evidence mislabeled | Test result incorrectly attached to base commit | Snapshot patch/index digest non-empty | Bind to workspace snapshot; require clean reproduction before commit-level proof |
| Git ref history loss | Force-push/rebase hides what was reviewed/tested | Webhook/ref observation gaps | Persist relevant ref observations and exact reviewed/tested commit OIDs |
| Rename identity error | Two artifacts conflated or one split incorrectly | Conflicting continuity evidence | Qualified continuity with method/confidence; explicit split/merge model |
| Cross-repository version mismatch | Feature context combines incompatible revisions | Missing workspace/release manifest | Multi-repo `CodeSnapshot`; compatibility and lockfile assertions |
| Namespace collision | Wrong record resolved | Duplicate `(namespace, logicalId)` check | Global composite identity; explicit aliases only |
| Authorization leakage | Hidden project inferred through paths/embeddings | Security red-team queries and access logs | Pre-filter traversal/search; permission-aware projections and caches; redact boundary |
| Evidence spoofing/tampering | False proof or provenance | Signature/digest verification | SLSA/in-toto-style attestations, signer identity, verification state, immutable digests |
| Clock skew/order ambiguity | Misordered distributed activities | Inconsistent observed/executed times | Monotonic ingestion sequence, source clock metadata, partial-order semantics, snapshot identity |
| Schema migration loss | Old assertions become invalid or change meaning | Replay/validation comparison | Version schemas, upcasters/transforms, dual-read validation, reversible migration |
| Retention destroys proof | Raw evidence removed before summary is trustworthy | Retention dependency graph | Preserve signed summary/attestation and digest; policy-aware archival before deletion |
| Agent context overload | Relevant fact buried in bookkeeping | Token use and answer-ablation tests | Layer budgets, path summaries, progressive disclosure, logical-ID deduplication |
| Agent context undercoverage | Important dependency omitted | Golden-context recall and downstream task failures | Minimum coverage constraints, omitted-risk report, role-specific budgets |
| Derived view mistaken for canonical | Cached summary drives incorrect mutation | Mutation API accepts view IDs as facts | Mark derived objects, prohibit direct mutation, include source watermarks/assertion IDs |
| Orphaned abandoned work | Hidden code/branches/decisions persist | Abandoned-work audit | Preserve links and classify disposition: merged, reverted, retained, deleted, unknown |
| Generated artifact noise | Huge graph and misleading authorship | Artifact-kind and generator analysis | Trace source and generator; selectively retain generated outputs needed for evidence |

## 16.2 Design invariants

The following invariants should be continuously checked:

1. Every current materialized edge resolves to one active canonical assertion.
2. Every authored assertion stores both logical and resolved version endpoints.
3. Every proof-grade result identifies a test/script version and code snapshot.
4. No `never`-carry assertion has an inheritance successor unless explicitly replaced by new evidence.
5. No current version pointer identifies an immutable version outside the logical record's namespace and lineage.
6. No same-scheme `decomposes`, `revisionOf`, or `supersedes` cycle exists.
7. Every cross-namespace assertion passes both endpoint authorization and policy checks.
8. Every derived view has a source watermark and algorithm/schema version.
9. Every semantic-only retrieval candidate is labeled and lacks proof status.
10. Every retrospective correction preserves what the system previously recorded.

---

# 17. Prototype and benchmark plan

## 17.1 Purpose

The prototype should test the architectural assumptions, not merely demonstrate that records can be inserted. It must compare alternative relationship/version models and retrieval strategies on the same gold dataset.

## 17.2 Representative dataset

Use three namespaces and three repositories:

| Namespace | Repository | Role |
|---|---|---|
| `payments-api` | `payments-api` | Backend service |
| `checkout-ui` | `checkout-ui` | Client application |
| `shared-auth` | `auth-lib` | Shared merchant/authentication library |

Required domain contents:

- **3 features**
  - durable payment idempotency;
  - payment authorization observability;
  - merchant-scoped checkout permissions.
- **10 requirements**
  - behavioral, security, interface, reliability, and performance examples;
  - at least four receive new versions.
- **3 current architecture decisions** and **2 superseded decision states/logical decisions**.
- **2 change requests plus 1 abandoned change request**.
- **18 work items** in a recursive tree at least four levels deep, including shared and cross-repository work.
- **4 branch/ref histories**, including normal merge, force-push after rebase, squash merge, and abandoned branch.
- **18 commits** total, including a merge commit, cherry-pick, squash result, and rebased equivalents.
- **8 selected code artifacts**, including one rename, one split, one generated artifact, and one shared-library symbol.
- **7 test cases** with at least two test-case versions.
- **14 execution runs**:
  - 6 passing;
  - 3 failing;
  - 2 skipped;
  - 2 stale due to later code/requirement changes;
  - 1 pass against a dirty working tree.
- **3 reviews**, one of which is invalidated by subsequent commits.
- **2 deployments/releases**, one spanning all three repositories.
- **8 or more record-version transitions**.
- **At least 35 relationship assertions**, including:
  - one `always` inheritance;
  - two `untilInvalidated` inheritances;
  - two `revalidate` outcomes, one accepted and one pending;
  - one `recompute` relation;
  - three `never` relations that must not carry;
  - one target that evolves concurrently with its source;
  - one active but unsubstantiated relation.
- **One causal conflict** where evidence both motivates a replacement and introduces a new tradeoff.
- **One authorization boundary** that prevents an otherwise relevant cross-namespace record from being retrieved.

## 17.3 Gold-standard artifacts

Create and version-control:

1. `logical-records.jsonl`
2. `record-versions.jsonl`
3. `relationship-assertions.jsonl`
4. `relationship-types.json`
5. `activities-and-evidence.jsonl`
6. `git-projections.jsonl`
7. `code-snapshots.jsonl`
8. `expected-current-graph.json`
9. `expected-historical-snapshots/`
10. `query-gold/` containing expected result sets and ranked relevance judgments
11. `mutation-scenarios/` with expected carry-forward transitions
12. `security-gold/` with visible and redacted outcomes

Every expected answer should distinguish:

```text
must include
may include
must exclude
explicit versus inferred
current versus historical
proof-eligible versus merely associated
```

## 17.4 Topology baselines

Implement three canonical/version baselines:

- **B1 Logical-only direct edges:** all relationships target stable logical IDs.
- **B2 Version-only copied edges:** relationships target versions and are copied on each revision.
- **B3 Recommended hybrid:** dual endpoints, assertion lifecycle, and materialized current edges.

Optional fourth baseline:

- **B4 Pure event log plus replayed graph projection.**

Compare retrieval baselines:

- **R1 Semantic only**
- **R2 Graph only**
- **R3 Semantic seeds plus bounded graph expansion**
- **R4 Graph filter/expansion plus semantic reranking**
- **R5 Recommended adaptive hybrid selected by query intent**

## 17.5 Correctness tests and acceptance thresholds

Thresholds below are proposed acceptance criteria **[V]**, not evidence that the current vector CLI already meets them.

| Test area | Method | Initial acceptance threshold |
|---|---|---:|
| Deterministic traversal | Compare all explicit query result sets to gold | **100%** exact for required explicit nodes/assertions |
| Historical reconstruction | Compare current, valid-at, and recorded-at cuts | **100%** gold assertions/versions; zero future leakage |
| Commit/snapshot reconstruction | Resolve runs and artifacts to exact code state | **100%** correct; dirty result never labeled as base-commit proof |
| Relationship inheritance precision | Eligible inherited assertions / all inherited | **>=99%** |
| Relationship inheritance recall | Expected inherited assertions found | **>=98%** |
| Forbidden evidence carry-forward | Mutation scenarios | **0** unsupported inherited proof/evidence assertions |
| Supersession | Replacement closes old current relation while preserving history | **100%** |
| Orphan detection | Seeded missing artifact/test/evidence cases | **100% recall**, **>=95% precision** |
| Stale-link detection | Seeded endpoint/field/evidence drift | **>=95% recall**, **>=90% precision** |
| Cycle handling | Structural and dependency cycle fixtures | **100%** structural rejection; all permitted traversals terminate |
| Cross-namespace traversal | Authorized and unauthorized fixtures | **100%** authorized result correctness; **0** unauthorized disclosure |
| Duplicate suppression | Alias/proxy/version fixtures | No duplicate logical records in default context; **100%** requested comparison versions retained |
| Projection consistency | Compare materialized edge index to assertions at watermark | **100%** after transaction completion/rebuild |
| Schema migration | Old/new schema replay and semantic comparison | **100%** valid records or explicitly quarantined; no silent semantic loss |

## 17.6 Retrieval quality tests

Construct at least 75 queries:

- the 25 required workloads;
- one current, one historical, and one adversarial variant of each where meaningful.

Use expert judgments for relevance and factual applicability.

| Metric | Initial threshold for recommended hybrid |
|---|---:|
| Precision@10 | **>=0.80** overall; **>=0.95** for deterministic traceability queries |
| Recall@20 | **>=0.90** |
| nDCG@20 | **>=0.85** |
| Multi-hop all-support recall | **>=0.85** on gold causal/proof chains |
| Unsupported explicit-link claims in generated answer | **0** |
| Semantic-only candidates correctly labeled | **100%** |
| Historical leakage rate | **0** |
| Unauthorized retrieval rate | **0** |

Do not optimize only aggregate means. Report every query class separately because graph-heavy proof queries and semantic-discovery queries have different ideal behavior.

## 17.7 Context-token efficiency

For 20 representative coding-agent tasks, compare:

- full 2-hop neighborhood;
- semantic top-K only;
- recommended compressed context bundle.

Measure:

```text
input tokens
must-include fact recall
irrelevant fact rate
answer correctness
agent completion success
time to first useful action
```

Initial success criteria:

- at least **40% fewer context tokens** than the uncompressed 2-hop neighborhood;
- at least **95% recall** of gold must-include facts;
- answer quality no more than **2 percentage points below** the best larger context, and preferably higher;
- at least **30% reduction** in irrelevant records.

## 17.8 Performance and scalability benchmark

Define a reproducible reference environment before interpreting latency, for example:

```text
8 vCPU, 32 GiB RAM, NVMe SSD
single local graph/metadata service
warm and cold cache runs separated
1 million logical records
5 million versions
20 million assertion revisions
50 million materialized adjacencies
10 million embedding vectors
```

Provisional p95 goals on that declared environment:

| Operation | p95 goal |
|---|---:|
| Exact logical/version resolution | <=100 ms |
| Current one-hop typed traversal | <=200 ms |
| Bounded two-hop traversal, <=500 result candidates | <=750 ms |
| Assertion-aware current context query | <=1.5 s |
| Hybrid semantic/graph retrieval | <=2.5 s |
| Historical graph slice, <=5,000 elements | <=3.0 s |
| Version creation with <=50 incident eligible assertions | <=500 ms excluding external recomputation |
| Projection rebuild throughput | Report elements/sec; target chosen after baseline |

These thresholds are less important than scaling curves. Test at 1x, 5x, and 10x the prototype's synthetic scale and report latency, memory, write amplification, index size, and rebuild time.

## 17.9 Write-amplification benchmark

For each topology baseline, execute 1,000 version mutations with degree distributions from 1 to 1,000 incident relationships.

Measure:

```text
records written per version
bytes written
relationships inspected
projection jobs emitted
transaction latency
repair operations after injected failures
```

Recommended success property:

```text
writes are O(changed or eligible assertions), not O(total graph size)
```

The hybrid may write more records than logical-only edges, but it should write materially fewer than indiscriminate version-only edge copying while preserving exact history.

## 17.10 Fault-injection tests

Inject:

- failure after version append but before successor assertions;
- duplicate ingestion webhook;
- out-of-order ref observations;
- stale materialized projection;
- unavailable Git host;
- partially unavailable namespace;
- invalid schema upgrade;
- embedding index one version behind;
- signature verification failure;
- authorization revocation after context caching.

The system must be recoverable through idempotent replay/rebuild without creating duplicate canonical assertions.

## 17.11 Evaluation decision rules

The recommended long-term model should be accepted when:

1. It is the only or simplest model to meet all historical and evidence-correctness invariants.
2. Its current-query latency is within 25% of the alpha property-graph baseline or remains under the absolute target.
3. Its write amplification is substantially lower than copy-all version edges.
4. Hybrid retrieval materially improves recall or context efficiency over semantic-only and graph-only approaches without adding unsupported claims.
5. Developers can correctly use the time and relationship APIs in usability tests.

If the full bitemporal model adds large operational cost without real correction/reconstruction demand, defer transaction-time history while retaining immutable assertions and fields needed to add it later.

---

# 18. Phased implementation roadmap

## 18.1 Phase 1: Minimal useful topology

**Goal:** answer the most important current-state agent questions while preserving a clean path to exact history.

### Record types

```text
Namespace, Repository, Feature, Requirement, Decision,
ChangeRequest, WorkItem, CodeArtifact, TestCase,
ExternalReference, RelationshipTypeDefinition
```

All versioned types have stable logical IDs and immutable version IDs.

### Relationship types

```text
contains, decomposes, addresses, requires, dependsOn,
constrains, justifiedBy, implements, validates,
revisionOf, supersedes, references
```

### Required CLI capabilities

```text
create/get/list record by logicalId and versionId
create new immutable version
create typed relationship with exact endpoint versions
resolve current version
bounded typed traversal with inverse labels
schema and relationship lint
current context bundle for file/task/requirement
export/import JSONL
```

### Migration implications

- Give every existing relationship a stable ID.
- Add source/target version IDs to existing edges when known.
- Mark unresolved legacy endpoints with explicit uncertainty; do not invent versions.
- Establish relationship registry before adding many custom predicates.

### Validation tests

- current requirement/decision/artifact/test navigation;
- logical versus version identity;
- acyclic decomposition and supersession;
- version creation under `always`, `untilInvalidated`, and `revalidate` policies;
- no unbounded traversal.

### Deferred complexity

Execution runs, Git snapshots, proof status, bitemporal corrections, federation, dense code indexes, and learned retrieval weighting.

---

## 18.2 Phase 2: Traceability and evidence

**Goal:** bind implementation and validation claims to exact code and observed results.

### Added record types

```text
ExecutionRun, Result/Finding, Review, Evidence/Attestation,
CodeSnapshot, GitCommitProjection, RefObservation
```

### Added relationship types

```text
modifies, produces, supports, contradicts, evidencedBy,
executes, executedAgainst, reviewOf, committedIn,
derivedFrom, invalidatedBy
```

### Required CLI capabilities

```text
capture clean or dirty code snapshot
ingest Git commit/ref/PR metadata
ingest test/build/review run
qualify assertion with evidence/confidence/scope
query passing/failing/skipped/stale evidence
orphan and unsupported-claim audit
verify digest/signature state
```

### Migration implications

- Convert applicable existing test-status metadata into immutable runs/results.
- Preserve original ingestion source and uncertainty.
- Stop using branch names as proof anchors.
- Add snapshot IDs to future CI and local validation records.

### Validation tests

- exact run-to-snapshot reconstruction;
- dirty worktree handling;
- designed validation versus passing evidence;
- review invalidation after new commits;
- Git rebase/force-push/squash/cherry-pick fixtures;
- no evidence carry-forward.

### Deferred complexity

Full valid/transaction bitemporality, historical graph snapshots, large-scale federation, automated semantic-link proposals.

---

## 18.3 Phase 3: Temporal correctness

**Goal:** reconstruct engineering truth and recorded belief, and manage relationship evolution safely.

### Added/expanded records

```text
bitemporal RecordVersion
bitemporal RelationshipAssertion revisions
relationship lifecycle events
projection watermarks
schema migration/upcaster records
```

### Relationship behavior

Implement all five carry policies:

```text
always, untilInvalidated, revalidate, recompute, never
```

Add:

```text
inheritedFromAssertionId
supersedesAssertionId
supportStatus
valid interval
transaction interval
field dependency selectors
```

### Required CLI capabilities

```text
--valid-at and --recorded-at queries
relationship diff between versions
transactional new-version algorithm
close/supersede/dispute/correct assertion
rebuild and verify current projections
stale inherited-link audit
historical export/snapshot
```

### Migration implications

- Existing creation times become initial transaction times.
- Valid times are inferred only where evidence exists; otherwise mark unknown/default and preserve provenance of inference.
- Direct consequential edges become assertion records with materialized shortcuts.
- Run dual-read comparison before removing legacy queries.

### Validation tests

- all bitemporal gold snapshots;
- retrospective correction without erasing prior belief;
- concurrent source/target evolution;
- projection lag and rebuild;
- schema evolution replay;
- write-amplification benchmark.

### Deferred complexity

Cross-organization ontology exchange and globally optimized graph analytics.

---

## 18.4 Phase 4: Cross-repository operation

**Goal:** support shared libraries, multi-repository features, workspace manifests, and permission-aware federation.

### Added/expanded records

```text
Component, ExternalDependency, Release/Deployment,
WorkspaceSnapshot, repository aliases/proxies,
authorization policy and source authority metadata
```

### Added relationship types

```text
cross-namespace dependsOn/requires/implements
builtAs, deployedAs, compatibleWith,
providedBy, consumes, releaseContains
```

### Required CLI capabilities

```text
namespace-qualified resolution
explicit cross-namespace relationship creation
federated traversal with authorization
multi-repository snapshot capture
shared-library impact query
release/deployment manifest ingestion
proxy/alias reconciliation
partial-availability reporting
```

### Migration implications

- Replace repository-local IDs with composite namespace-qualified identities at API boundaries.
- Preserve local aliases.
- Detect and merge duplicated shared-library proxies only through an auditable operation.
- Rebuild embedding and adjacency partitions under authorization scope.

### Validation tests

- cross-repository impact and release reconstruction;
- authorized versus unauthorized traversal;
- namespace collision;
- unavailable external namespace;
- shared-library version mismatch;
- multi-repository proof applicability.

### Deferred complexity

Broad cross-organization RDF federation unless a concrete integration requires it.

---

## 18.5 Phase 5: Retrieval optimization

**Goal:** deliver the smallest sufficient, explainable context for each agent task.

### Added derived structures

```text
version embeddings
relationship-aware retrieval documents
impact indexes
traceability matrices
context bundles
community summaries for global queries
retrieval benchmark and feedback records
```

### Required CLI capabilities

```text
semantic search with type/time/namespace filters
intent-specific bounded graph expansion
hybrid reranking and path scoring
context token budgets and progressive disclosure
why-included explanations
semantic-link proposal workflow
embedding/model migration
retrieval evaluation runner
```

### Migration implications

- Re-embed immutable versions under a versioned model.
- Keep old and new indexes during evaluation.
- Invalidate relationship-derived documents through source watermarks.
- Preserve exact search configuration in benchmark results.

### Validation tests

- semantic-only, graph-only, and hybrid comparison;
- precision/recall/nDCG and multi-hop all-support recall;
- context-token efficiency;
- stale embedding and derived-summary invalidation;
- authorization leakage red-team;
- agent task completion ablation studies.

### Deferred complexity

- Native hypergraph storage;
- automatic causal assertion without review;
- unrestricted ontology inference;
- globally embedding every raw execution/log record;
- learned retrieval policies before sufficient gold feedback exists.

## 18.6 Phase gates

| Gate | Required outcome |
|---|---|
| Phase 1 -> 2 | Agents can navigate request/requirement/decision/task/artifact/test chains with exact version endpoints |
| Phase 2 -> 3 | Runs and reviews are bound to exact snapshots; evidence is not overgeneralized |
| Phase 3 -> 4 | Historical gold tests pass; relationship inheritance is reliable; current projection is rebuildable |
| Phase 4 -> 5 | Cross-namespace identity and authorization are correct under partial failure |
| Production optimization | Hybrid retrieval improves measured outcomes, not only subjective demos |

---

# 19. Open questions requiring experimentation

## 19.1 Highest-priority questions

| Priority | Open question | Why it matters | Proposed experiment |
|---:|---|---|---|
| 1 | Which relationship predicates actually require assertion records in alpha? | Reifying too little loses history; reifying everything adds query and token cost | Implement the same workloads with direct, selectively asserted, and universally asserted edges; compare correctness, latency, developer error, and context size |
| 2 | How often do retrospective corrections require transaction time rather than only immutable history? | Full bitemporality is valuable but operationally expensive | Instrument six to twelve weeks of real vector CLI usage; classify corrections as engineering-time change versus knowledge correction |
| 3 | Can agents reliably apply carry-forward policies, or must every `revalidate` relation involve a human? | Automated inheritance is a primary correctness risk | Run mutation scenarios with rule-only, agent-reviewed, and human-reviewed decisions; measure precision, recall, and review effort |
| 4 | Which field changes invalidate each relation type? | Coarse version changes create too many stale warnings | Learn and manually validate predicate-specific dependency selectors from prototype history |
| 5 | What is the minimum snapshot data needed to reproduce local and CI evidence? | Complete snapshots can be expensive and sensitive | Reproduction study across clean, dirty, generated, and multi-repository runs; ablate patch, untracked, config, environment, and toolchain fields |
| 6 | What should count as proof that a test result applies to a requirement? | False proof is more harmful than missing convenience | Define policies by requirement kind; compare exact-version, compatibility-range, and changed-field approaches against expert judgments |
| 7 | How should conceptual validity align with Git commits? | Requirements and decisions do not always have a one-to-one commit boundary | Compare explicit baselines, merge/release milestones, authored validity time, and inferred commit ranges on real changes |
| 8 | Which retrieval order performs best by query class? | Semantic-first and graph-first have different failure modes | Benchmark adaptive, semantic-first, and graph-first pipelines across the 25 workload classes |
| 9 | How much relationship context should be embedded? | Relationship summaries improve recall but can become stale | Compare intrinsic-only embeddings, derived one-hop summaries, path summaries, and late graph reranking |
| 10 | Can a compressed context bundle preserve coding-agent success? | Token savings are useful only if task quality remains high | Agent task ablation with full graph, semantic top-K, fixed 2-hop, and recommended budgeted bundle |

## 19.2 Identity and versioning questions

1. Should material changes always remain versions of one logical record, or can a change split one logical identity into several? Define split/merge operations and test them on requirement and code-artifact refactors.
2. Should concurrent valid versions be allowed for scoped alternatives, jurisdictions, editions, or release branches? If so, replace a single `currentVersionId` with an explicit current-version set by context.
3. How should logical IDs be minted and merged across imported workspaces without central coordination?
4. How long should closed assertion history remain online before archival, and which summaries must remain queryable?
5. Does the current vector CLI version model already guarantee immutable content and monotonic lineage strongly enough for bitemporal projections?

## 19.3 Relationship semantics questions

1. Is `satisfies` necessary as a separate predicate, or should verified fulfillment be a policy result over `implements` plus evidence?
2. Should `committedIn` relate a code-artifact version, a work item, a change set, or all three? Test which representation avoids misleading claims in squash/cherry-pick workflows.
3. How should partial implementation or partial validation be represented: confidence, coverage fraction, scoped qualifiers, or decomposed requirement criteria?
4. Should disputes be statuses on assertions or first-class counter-assertions? The latter preserves competing claims better but increases graph size.
5. Which relation categories should be permitted to cross authorization boundaries, and what redacted boundary information is safe to reveal?
6. How should agent-generated assertions expire or earn trust relative to human-authored and externally verified assertions?

## 19.4 Git and code questions

1. Which code-artifact granularity yields the best value: component, API, file, symbol, or a dynamic mix?
2. Can SCIP symbol identities remain stable enough across revisions to assist continuity, or must they always be revision-scoped [S27]?
3. When are patch-equivalence links among rebased, squashed, and cherry-picked commits reliable enough to store as assertions?
4. Should referenced Git objects be cached as raw objects, structured projections, or both for offline forensic use?
5. How should generated artifacts be retained when they are needed for deployment evidence but overwhelm agent navigation?
6. What is the correct authority when Git, CI, deployment manifests, and a developer snapshot disagree?

## 19.5 Temporal storage questions

1. Should history be stored in the same backend as current records or in a separate history store? Aion and AeonG support the inference that separating current and historical access can reduce current-query overhead, but vector CLI-specific measurements are required [S14].
2. Should valid/transaction intervals be attached directly to versions and assertions, or reconstructed from append-only lifecycle events?
3. What projection consistency is required: synchronous for local mutations, asynchronous for imports, or one uniform rule?
4. Can interval compaction preserve all required recorded-at semantics while reducing storage?
5. What clock and partial-order model is needed across agents, Git hosts, CI systems, and workspaces?

## 19.6 Federation and governance questions

1. Is a namespace primarily an authorization boundary, an ownership boundary, a repository boundary, or a graph collection? These should not be conflated without policy.
2. How should records be referenced after a namespace is renamed, moved, archived, or deleted?
3. Should cross-namespace assertions be owned by the source, target, a neutral integration namespace, or an assertion authority?
4. How are conflicting schemas and relationship definitions reconciled across workspaces?
5. Is an RDF/PROV/OSLC export sufficient for interoperability, or will any consumer require RDF as the live canonical store?

## 19.7 Retrieval and evaluation questions

1. Which graph path features predict usefulness to coding agents beyond distance and predicate weight?
2. Do community summaries help the vector CLI's global architecture questions, or are the graphs too structured and small for GraphRAG-style indexing to add value [S30]?
3. Does Personalized PageRank improve multi-hop retrieval enough to justify hub-normalization complexity [S29]?
4. What constitutes a gold context bundle when several different bundles enable a correct answer?
5. How should retrieval learn from agent actions without allowing feedback loops to make frequently retrieved but wrong records more prominent?
6. Which metrics correlate with actual code correctness: P@K, all-support recall, token efficiency, task completion, or post-change defect rate?

## 19.8 Assumptions most likely to change the recommendation

The overall recommendation would need reconsideration if testing shows any of the following:

- historical reconstruction and retrospective correction are rarely needed, while assertion maintenance dominates cost;
- the vector CLI cannot atomically create a version and its relationship transitions;
- an external lifecycle tool already supplies reliable versioned traceability and the vector CLI only needs a read-through projection;
- most agent queries are corpus-global semantic questions rather than anchored software-lifecycle queries;
- a regulatory requirement mandates a standards-native RDF/PROV store or a complete event ledger;
- code-index and Git integrations cannot supply stable snapshot identities;
- cross-repository authorization makes a single connected graph operationally unacceptable.

Even under those conditions, stable logical identity, immutable versions, exact execution snapshots, and explicit evidence scoping remain sound principles.

---

# 20. Final recommendation with confidence level

## 20.1 Recommendation

Adopt the full layered bitemporal hybrid as the target architecture, but implement it through the artifact-centered alpha. The alpha should not be a disposable simplified schema. It must establish the migration-critical invariants immediately:

- stable namespace-qualified logical IDs;
- immutable record versions;
- exact source and target version IDs on every authored relationship;
- stable relationship IDs and a versioned relationship-type registry;
- predicate-specific carry-forward policies;
- selective assertion records for evidence, supersession, time, confidence, and Git/snapshot binding;
- external Git authority and exact `CodeSnapshot` subjects;
- current direct edges as rebuildable indexes, not independent facts.

After evidence ingestion and snapshot binding are reliable, add complete assertion lifecycle and bitemporal reconstruction. Federation and retrieval optimization should follow semantic correctness, not precede it.

## 20.2 Confidence assessment

| Finding | Confidence | Basis |
|---|---:|---|
| Stable logical identity must be separated from immutable versions | **0.94** | Directly required by workloads; supported by provenance specialization patterns |
| Consequential relationships need addressable qualified assertions | **0.92** | Required for evidence, time, confidence, endpoint versions, and inheritance history; supported by PROV/RDF patterns |
| Git should remain externally authoritative | **0.93** | Git object/ref semantics and duplication risk are well established |
| Test design, execution, and result must be separated | **0.95** | Required for evidence applicability and reflected in OSLC QM |
| Bitemporal valid and transaction time is the strongest historical model | **0.88** | Established temporal-graph model; vector CLI usage frequency still unmeasured |
| Full event sourcing should not be the alpha default | **0.86** | Complexity documented in official guidance and empirical literature; audit requirements could change priority |
| Artifact-centered topology is the best alpha organizing model | **0.84** | Strong fit to coding-agent anchors and current vector CLI primitives; needs prototype validation |
| Proposed hybrid retrieval pipeline will outperform either semantic or graph-only retrieval | **0.72** | Supported by related research patterns but task- and dataset-dependent |
| Proposed scoring weights and performance thresholds are appropriate | **0.55** | Deliberate starting hypotheses requiring benchmark calibration |

**Overall architectural confidence: 0.84 (high-moderate).**

## 20.3 Concise decision statement

> **Recommended topology:** Layered, federated, bitemporal hybrid state-and-event property graph with stable logical entities, immutable record versions, versioned relationship assertions, immutable activity/evidence records, external Git authority, materialized current edges, and derived retrieval views.
>
> **Recommended alpha topology:** Artifact-centered typed property graph with dual logical/version identity, exact endpoint versions on all relationships, a governed predicate registry, selective assertion records, and external Git/code snapshots.
>
> **Primary reasons:** It answers current navigation, causal/provenance, historical, evidence, Git, cross-repository, and hybrid-retrieval workloads without making any one projection the sole source of truth. It also prevents passing tests, reviews, and commit bindings from being silently carried to versions they never evaluated.
>
> **Major tradeoffs:** More records, relationship lifecycle logic, time semantics, projection consistency, snapshot capture, and schema governance than a flat graph. The full design should therefore be phased and benchmarked.
>
> **Rejected alternatives and why:** A rooted hierarchy cannot express cross-cutting traceability; logical-ID-only edges lose exact history; version-only copied edges amplify writes and become stale; Git-native modeling omits intent and evidence semantics; pure event sourcing is too operationally complex for alpha; universal RDF/ontology-first storage is unnecessary unless interoperability becomes the dominant requirement; native hypergraphs add tooling cost where execution/assertion nodes suffice.
>
> **Assumptions requiring validation:** Frequency of retrospective corrections, reliable automated carry-forward, useful code-artifact granularity, minimum reproducible snapshot contents, hybrid retrieval weights, context-budget effectiveness, and acceptable latency/storage at projected scale.
>
> **First prototype to build:** The three-repository gold dataset and alpha property graph, implementing dual identity, the 18-predicate core vocabulary, selective assertion records, exact clean/dirty `CodeSnapshot` binding, the new-version carry-forward state machine, the 25 required query plans, and side-by-side logical-only/version-copy/hybrid benchmarks.

---

# Bibliography and authoritative sources

The research brief required authoritative sources where possible. Standards and official documentation are listed first; peer-reviewed and preprint research follows. Accessed 2026-07-26 unless a publication identifier is sufficient.

- **[S1] User-supplied research specification.** "Deep Research Prompt: Graph Topologies for an Agentic Software-Development Knowledge Graph," 2026-07-26. This document defines the target vector CLI capabilities, workloads, scoring framework, and deliverable requirements.

- **[S2] O. C. Z. Gotel and A. C. W. Finkelstein.** "An Analysis of the Requirements Traceability Problem." Proceedings of the First IEEE International Conference on Requirements Engineering, 1994, pp. 94-101. DOI: https://doi.org/10.1109/ICRE.1994.292398. Open record: https://discovery.ucl.ac.uk/id/eprint/749/

- **[S3] Fangchao Tian, Tianlu Wang, Peng Liang, Chong Wang, Arif Ali Khan, and Muhammad Ali Babar.** "The Impact of Traceability on Software Maintenance and Evolution: A Mapping Study." Journal of Software: Evolution and Process 33(10), 2021, e2374. DOI: https://doi.org/10.1002/smr.2374

- **[S4] OASIS Open Services for Lifecycle Collaboration.** "OSLC Requirements Management Version 2.1, Part 1: Specification" and associated vocabulary. https://docs.oasis-open-projects.org/oslc-op/rm/v2.1/ps02/requirements-management-spec.html

- **[S5] OASIS Open Services for Lifecycle Collaboration.** "OSLC Quality Management Version 2.1, Part 1: Specification" and associated vocabulary. https://docs.oasis-open-projects.org/oslc-op/qm/v2.1/psd02/quality-management-spec.html

- **[S6] OASIS Open Services for Lifecycle Collaboration.** "OSLC Change Management Version 3.0, Part 1: Specification" and associated vocabulary. https://docs.oasis-open-projects.org/oslc-op/cm/v3.0/psd03/change-mgt-spec.html

- **[S7] W3C.** "PROV-O: The PROV Ontology." W3C Recommendation, 30 April 2013. https://www.w3.org/TR/prov-o/

- **[S8] W3C.** "Constraints of the PROV Data Model." W3C Recommendation, 30 April 2013. https://www.w3.org/TR/prov-constraints/

- **[S9] W3C.** "Linking Across Provenance Bundles." W3C Note, 30 April 2013. https://www.w3.org/TR/prov-links/

- **[S10] W3C RDF-star Working Group.** "RDF 1.2 Concepts and Abstract Data Model." Working Draft/current draft-track specification. https://www.w3.org/TR/rdf12-concepts/

- **[S11] W3C.** "Shapes Constraint Language (SHACL)." W3C Recommendation, 20 July 2017. https://www.w3.org/TR/shacl/ . See also current SHACL 1.2 draft work: https://www.w3.org/TR/shacl12-core/

- **[S12] W3C.** "OWL 2 Web Ontology Language Document Overview, Second Edition." W3C Recommendation, 11 December 2012. https://www.w3.org/TR/owl2-overview/

- **[S13] ISO/IEC.** "ISO/IEC 39075:2024 Information technology - Database languages - GQL." 2024. https://www.iso.org/standard/76120.html

- **[S14] Georgios Theodorakis, James Clarkson, and Jim Webber.** "Aion: Efficient Temporal Graph Data Management." EDBT 2024. Publication page: https://jimwebber.org/publication/2024-edbt/ . Related current/history separation design: Jiamin Hou et al., "AeonG: An Efficient Built-in Temporal Support in Graph Databases," arXiv:2304.12212, https://arxiv.org/abs/2304.12212

- **[S15] Martin Junghanns et al.** "Distributed Temporal Graph Analytics with GRADOOP." The VLDB Journal, 2021. DOI: https://doi.org/10.1007/s00778-021-00667-4

- **[S16] Microsoft Azure Architecture Center.** "Event Sourcing Pattern." https://learn.microsoft.com/en-us/azure/architecture/patterns/event-sourcing

- **[S17] Michiel Overeem, Marten Spoor, Slinger Jansen, and Sjaak Brinkkemper.** "An Empirical Characterization of Event Sourced Systems and Their Schema Evolution - Lessons from Industry." Journal of Systems and Software 178, 2021, 110970. DOI: https://doi.org/10.1016/j.jss.2021.110970

- **[S18] Git project.** "Git Internals - Git Objects" and "Git Branching - Branches in a Nutshell." https://git-scm.com/book/en/v2/Git-Internals-Git-Objects and https://git-scm.com/book/en/v2/Git-Branching-Branches-in-a-Nutshell

- **[S19] Git project.** `git-rebase` official documentation. https://git-scm.com/docs/git-rebase

- **[S20] Git project.** `git-push` official documentation. https://git-scm.com/docs/git-push

- **[S21] Git project.** `git-cherry-pick` official documentation. https://git-scm.com/docs/git-cherry-pick

- **[S22] Git project.** `git-diff` official documentation, including rename/copy detection options. https://git-scm.com/docs/git-diff

- **[S23] Git project.** "Git Tools - Submodules." https://git-scm.com/book/en/v2/Git-Tools-Submodules

- **[S24] SLSA.** "Provenance" specification, SLSA v1.2. https://slsa.dev/spec/v1.2/provenance

- **[S25] in-toto Attestation Framework.** "Statement" specification. https://github.com/in-toto/attestation/blob/main/spec/v1/statement.md

- **[S26] in-toto.** "Link Metadata" specification/documentation. https://github.com/in-toto/docs/blob/master/in-toto-spec.md

- **[S27] Sourcegraph and contributors.** "SCIP: Source Code Intelligence Protocol." https://github.com/sourcegraph/scip and https://scip-code.org/

- **[S28] X. Zhu et al.** "Knowledge Graph-Guided Retrieval Augmented Generation" (`KG2RAG`). arXiv preprint. https://arxiv.org/abs/2502.06864

- **[S29] Bernal Jimenez Gutierrez, Yiheng Shu, Yu Gu, Michihiro Yasunaga, and Yu Su.** "HippoRAG: Neurobiologically Inspired Long-Term Memory for Large Language Models." arXiv:2405.14831. https://arxiv.org/abs/2405.14831

- **[S30] Darren Edge et al.** "From Local to Global: A Graph RAG Approach to Query-Focused Summarization." arXiv:2404.16130. https://arxiv.org/abs/2404.16130

- **[S31] OASIS Open Services for Lifecycle Collaboration.** "OSLC Core Version 3.0, Part 6: Resource Shape." https://docs.oasis-open-projects.org/oslc-op/core/v3.0/os/resource-shape.html

- **[S32] Martin Fowler.** "Event Sourcing." https://martinfowler.com/eaaDev/EventSourcing.html

- **[S33] Orlena Gotel et al.** "The Quest for Ubiquity: A Roadmap for Software and Systems Traceability Research." 20th IEEE International Requirements Engineering Conference, 2012. DOI: https://doi.org/10.1109/RE.2012.6345841

- **[S34] Alexander Delater and Barbara Paech.** "Tracing Requirements and Source Code during Software Development: An Empirical Study." 2013 ACM/IEEE International Symposium on Empirical Software Engineering and Measurement. DOI: https://doi.org/10.1109/ESEM.2013.16

## Source-status caveats

- PROV-O, PROV Constraints, Git documentation, SLSA, in-toto, OSLC standards, SHACL 1.0, and OWL 2 are used for established semantics or official object models.
- RDF 1.2 and SHACL 1.2 were draft-track work in 2026. The recommendation does not require draft-only features.
- Graph-RAG publications support retrieval patterns, not a guarantee of performance on the vector CLI dataset. All retrieval weights and thresholds in this report are validation hypotheses.
- The temporal-graph papers demonstrate viable models and storage strategies; they do not establish that the same physical architecture is optimal for the vector CLI.
