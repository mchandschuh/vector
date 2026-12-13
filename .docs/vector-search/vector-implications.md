# What HypRAG means for Vector

This file covers how Vector uses pgvector today and what the HypRAG paper's findings imply.

Every statement about current behaviour cites a file and line in this repository, as of the working tree on 2026-12-13. Statements about the paper cite [paper.md](paper.md) or the paper's pages. Four labels are used:

- **PROPOSAL**: a suggestion for discussion. Nothing in this file has been decided or implemented.
- **[inferred]**: reasoned from code or SQL, not executed. I did not connect to any database. Specifically, I did not run `EXPLAIN` against the `vector-postgres` container.
- **[observed]**: seen directly in a file or tool output.
- **OPEN**: an unanswered question.

## 1. How Vector uses pgvector today

### 1.1 Extension, version, columns

- **pgvector v0.8.2**, built from source into the Postgres 17 image.
  - `docker/postgres/Dockerfile:7`: `ARG PGVECTOR_REF=v0.8.2`.
  - The build uses `make -C /tmp/pgvector OPTFLAGS=` (`docker/postgres/Dockerfile:17`).
  - The image tag is `vector-postgres:pg17-age-1.6.0-pgvector-0.8.2` (`compose.yaml:7`).
- Extensions are created in `src/core/storage/postgres/sql/001_init.sql:7-8`: `CREATE EXTENSION IF NOT EXISTS vector;` and `... age;`.
- **One vector column per record version:** `embedding vector(1536)` (`001_init.sql:73`).
  - Alongside it, `001_init.sql:66-72` holds provenance columns: `embedding_text`, `embedding_text_hash`, `embedding_provider`, `embedding_model`, `embedding_dimensions`, `embedding_state`, `embedded_at`.
- **A retained prior vector** for re-embedding windows: `prior_embedding vector(1536)` (`036_embedding_migration_retention.sql:3`). That migration's comment says: "The fixed vector dimension remains 1536" (`036...sql:2`).
- `derived_retrieval_documents` (`035_derived_retrieval_documents.sql`) records `embedding_provider`, `embedding_model`, `embedding_dimensions` and `embedding_text_hash`, but has **no vector column**. **[observed]** `grep "vector("` over all 56 SQL migrations finds only the two columns above.

### 1.2 Indexes

| Index | Definition | File |
|---|---|---|
| `idx_record_versions_current_active_user_embedding` | `USING hnsw (embedding vector_cosine_ops) WHERE is_current = true AND status = 'active' AND record_kind <> 'system'` | `002_indexes.sql:7-13` |
| `idx_record_versions_prior_embedding_hnsw` | `USING hnsw (prior_embedding vector_cosine_ops) WHERE prior_embedding IS NOT NULL` | `036_embedding_migration_retention.sql:9` |

- **[observed]** There is no IVFFlat index.
- **[observed]** Neither index sets `WITH (m = ..., ef_construction = ...)`, so pgvector's defaults apply: `m` 16 and `ef_construction` 64 (pgvector README v0.8.2, "Index Options").
- **[observed]** `grep -rnE "hnsw\.|ivfflat\.|iterative_scan|ef_search"` over `src/` and `tests/` returns nothing.
- **[observed]** `compose.yaml` and `docker/` contain no `hnsw`, `ef_search` or `iterative` setting. The only server `-c` option is `shared_preload_libraries=age` (`compose.yaml:14`).
- **[observed]** No `ALTER DATABASE/SYSTEM/ROLE ... SET` appears in `src/`.
- **[inferred]** So the application never changes `hnsw.ef_search` from its default of 40, and iterative index scans are off. The README says iterative scans are opt-in "Starting with 0.8.0". I did not inspect the live database's settings, which an operator could have changed outside the repository.

### 1.3 Embedding model

- The default model is `openai/text-embedding-3-small` with 1536 dimensions, via OpenRouter:
  - `src/core/config/configTypes.ts:62-66`;
  - `src/core/config/resolveConfig.ts:37,40`;
  - `src/core/embeddings/OpenRouterEmbeddingProvider.ts:21`.
- The request body sends only `model`, `input` and optional provider routing (`OpenRouterEmbeddingProvider.ts:188-203`). It sends no `dimensions` parameter.
- OpenAI's embeddings FAQ says: "OpenAI embeddings have unit length" (developers.openai.com embeddings guide, via WebFetch).
  - **OPEN / unverified:** whether vectors arrive in Vector unchanged and unit-norm through OpenRouter. This could be checked with one read-only query, `SELECT vector_norm(embedding) ... LIMIT n`. The README function table lists `vector_norm(vector) → double precision`. I did not run the query.

### 1.4 Search (`src/core/search/PostgresSearchProvider.ts`)

- **Vector search.**
  - Distance is cosine. The score is `1 - (expr <=> $1::vector)` and results are ordered by `expr <=> $1::vector` (lines 96, 99).
  - Filters for namespace, logical type and tags are added as `WHERE` conditions (lines 51-83).
- **Default vector source.**
  - When `vectorSource` is `'current'`, `expr` is `embedding`. When it is `'prior'`, `expr` is `prior_embedding`. **Otherwise** it is `COALESCE(embedding, prior_embedding)` (lines 31-35).
  - The CLI option `--vector-source` has no default (`src/commands/search.command.ts:103-107`). The value is passed straight through (`search.command.ts:147, 221`), and `hybridSearch` does not set it (lines 207-217).
  - **[observed]** So the default search orders by `COALESCE(embedding, prior_embedding) <=> $1`.
- **[inferred, not EXPLAIN-verified]** The default search probably does not use HNSW.
  - Postgres matches an index to an `ORDER BY` only when the ordering expression is the indexed expression. Both HNSW indexes index a bare column (`embedding` or `prior_embedding`), not the `COALESCE(...)` expression.
  - If this is right, default searches are **exact scans** over the filtered rows. That gives perfect recall and linear cost. Only `--vector-source current` or `prior` could use an HNSW index.
  - This also means today's default search is unaffected by HNSW recall loss. Each of the HNSW tuning proposals below only matters for the paths that do hit the index.
  - It is worth confirming with `EXPLAIN` on a non-production database.
- **[inferred] Filtering with HNSW.** When the index *is* used (`vectorSource='current'`), the namespace, type and tag filters are applied after the index scan. The pgvector README warns: "With approximate indexes, filtering is applied *after* the index is scanned. If a condition matches 10% of rows, with HNSW and the default `hnsw.ef_search` of 40, only 4 rows will match on average." With `ef_search` at 40 and no iterative scan, a selective namespace filter can return fewer than `limit` rows.
- **Hybrid search** (lines 201-280).
  - It fetches `limit * 2` hits from each of vector and keyword search (lines 214, 227).
  - Each hit scores `1 / (i + 60)`, where `i` is the 0-based array index (lines 241-264).
  - The two scores combine as `vectorWeight * vectorScore + keywordWeight * keywordScore`, with both weights defaulting to `0.5` (lines 203-204, 271).
  - **[observed]** The code comment calls this "RRF fusion" (line 232). The pgvector-python RRF example uses `1.0 / (k + rank)` with `RANK()`, which starts at 1, and `k = 60`. Vector's `1/(i+60)` with 0-based `i` equals `1/(59 + rank)`. The constant differs by one, and the per-list weights are an addition to that example.
  - After fusion, each result triggers one more query to fetch record details (lines 283-301).

### 1.5 Semantic link proposals (`src/core/retrieval/SemanticLinkProposalService.ts`)

- Similarity is cosine between two specific records: `1 - (source.embedding <=> target.embedding) AS similarity` (lines 77-87).
- The threshold must be in [0, 1] (line 75). A proposal fails if similarity is below the threshold (line 91).
- On acceptance, the similarity becomes the governed assertion's `confidence` (line 151) and `metadata.semanticSimilarity` (line 154).
- The class comment states the policy: "it never treats similarity as a relationship fact" (line 57).

### 1.6 Retrieval evaluation (`src/core/retrieval/RetrievalEvaluationService.ts`)

This service computes precision@k, recall@k, nDCG@k, "multiHopAllSupportRecall" and "contextTokenEfficiency" from caller-supplied `rankedIds` and `relevantIds`. It can persist the result as a `retrieval-evaluation-result` record. **[observed]** It measures relevance. It does not measure ANN fidelity or hubness.

### 1.7 Graph and hierarchy

- Relationships live in SQL tables: `relationships` (`001_init.sql:84` onward) and `relationship_assertions` (migration `021`).
- **[observed]** In this repository at commit `d8772d9` (plus the uncommitted working tree), a case-insensitive grep for `agtype|ag_catalog|cypher|create_graph` over every file outside `node_modules` and `.git` matches only documentation, not code.
  - The AGE extension is created (`001_init.sql:8`) and preloaded (`compose.yaml:14`).
  - `050_graph_change_journal.sql` is a relational journal table (`graph_change_journal`), not an AGE graph.
  - This agrees with the existing `.docs/release-to-github/assessment.md:27`: "AGE is installed but unused".
  - Domain modules now live in separate repositories (recent commit `a0a7dd5`). I did not search those repositories.
- The relationship categories visible in the code are `logical`, `evidentiary` and `lineage` (`SemanticLinkProposalService.ts:26, 200`).

### 1.8 Design intent

The design report recommends "late fusion using reciprocal rank fusion between pgvector similarity and PostgreSQL FTS rank" and a "partial HNSW index aligned to default search behavior" (`.docs/vector-deep-research-report.md:14, 964`). See the "Search and query model" section starting at line 909. It also justifies the partial index: "pgvector documents that approximate indexes apply filtering after scanning and explicitly recommends partial indexing for selective values" (line 503). The report does not mention hyperbolic embeddings. **[observed]** A case-insensitive grep for "hyperbolic|poincar|lorentz" over the report returns nothing.

**Inaccuracy in the current design-versus-code alignment** **[inferred, not EXPLAIN-verified]**:
- The report justifies the partial HNSW index as "aligned to default search behavior" (line 14; also line 503).
- The code's *default* vector search orders by `COALESCE(embedding, prior_embedding) <=> $1` (§1.4). That probably cannot use the partial index.
- The index's predicate matches the default filters, but its indexed expression does not match the default ordering expression. The report's statement probably no longer holds for the code as written.

**Location of migrations.** There is no top-level `migrations/` directory. **[observed]** `ls migrations` fails. The SQL migrations live in `src/core/storage/postgres/sql/` (56 files, `001_init.sql` to `056_...`).

## 2. What the paper's findings mean for Vector

### 2.1 What does not transfer directly

1. **The model itself.**
   - HypRAG's gains come from *training* new encoders (HyTE-FH: 149M parameters, trained from MLM through contrastive fine-tuning on H100s) or a hybrid projection head (HyTE-H) (paper pp. 6–7).
   - Vector calls a hosted embedding API (§1.3). Nothing in Vector can produce hyperbolic embeddings today.
   - I found no official HyTE weights (see [paper.md §6](paper.md)).
   - So adopting HypRAG means hosting a local encoder, which is new infrastructure for Vector.
2. **The norm-encodes-specificity finding.**
   - The paper's specificity signal is the *radius* r(x) = x0 (paper p. 4; Figure 4).
   - If Vector's vectors are unit-norm, as OpenAI says its embeddings are (§1.3, unverified for OpenRouter), they carry **no radial information at all**. This cannot be harvested from existing embeddings.
3. **Cosine operator class.**
   - The sign-flip reduction gives a **maximum inner product** search (paper p. 6). In pgvector that is `<#>` with `vector_ip_ops`.
   - Vector's indexes are `vector_cosine_ops` and its queries use `<=>` (§1.2, §1.4). Cosine normalises away the norm, which is exactly the hierarchy signal.
   - **[inferred]** Hyperbolic vectors searched with Vector's current operator would lose the property the paper relies on.
4. **Fixed 1536 dimensions.**
   - HyTE outputs "768-dimensional embeddings" (p. 7), and it is unclear whether the time coordinate is included.
   - Vector's columns are fixed at `vector(1536)` (§1.1). A hyperbolic vector needs **a new column or table**. It cannot be stored in `embedding`, because the type, operator and score semantics all differ.
   - At 768 or 769 dimensions it would fit within pgvector's HNSW limit of "up to 2,000 dimensions" for `vector`.
5. **The size of the reported gains.** Many reported results do not transfer to Vector's setting:
   - The benchmarks are RAGBench domain QA (CovidQA, Cuad, Emanual, DelucionQA, ExpertQA), MTEB English, an authors' MeSH set and a 25-paragraph probe.
   - Vector's corpus is personal and agent records: decisions, notes, habits and work items.
   - No experiment compares against `text-embedding-3-small`.
   - Several of the paper's statements are internally inconsistent ([paper.md §5](paper.md#5-internal-inconsistencies-found-while-checking-the-paper)).
   - **[inferred]** Expect nothing specific. The paper gives no basis for predicting gains on Vector's data.

### 2.2 What could be adopted (proposals)

The ordering runs from cheapest and model-independent to most invasive.

**P1. PROPOSAL: Measure ANN fidelity on Vector's own data (paper Table 4 method).**
- For a sample of queries, compare HNSW top-k against exact top-k.
- One way to get the exact result is to force a sequential scan, for example with `SET LOCAL enable_indexscan = off`. This is a standard PostgreSQL planner setting, not a pgvector one, and I did not test it here. Another is to order by an expression that cannot use the index, such as the existing `COALESCE` form.
- Report Recall@k as in paper p. 8. This needs no model change, and it tells us whether `ef_search` = 40 is adequate.
- **OPEN:** first confirm whether default searches use HNSW at all (§1.4). If they do not, this matters only for `--vector-source current` / `prior`.

**P2. PROPOSAL: Resolve the `COALESCE` default.**
- **[inferred]** The default vector source probably prevents HNSW use. There are three options, and the choice belongs to the owner:
  - (a) Accept exact scans while the corpus is small.
  - (b) Default to `current` outside a migration window. That uses the partial HNSW index, with the filtering caveat in §1.4.
  - (c) Rewrite the query as a `UNION` of an indexable `embedding` branch and an indexable `prior_embedding` branch.
- This is independent of the paper. It surfaced while checking how HNSW applies.

**P3. PROPOSAL: Enable iterative scans or raise `ef_search` on filtered HNSW queries.**
- Use `SET LOCAL hnsw.iterative_scan = strict_order` or `SET LOCAL hnsw.ef_search = ...` inside the search transaction (pgvector README, "Iterative Index Scans" and "Query Options").
- This addresses the post-filtering shortfall the README describes.

**P4. PROPOSAL: Switch `<=>`/`vector_cosine_ops` to `<#>`/`vector_ip_ops`, but only if vectors are confirmed unit-norm.**
- pgvector says to "use inner product for best performance" for normalised vectors (README "Performance").
- The paper does not motivate this; pgvector does. Rankings would be unchanged for unit vectors. Scores would change from `1 - cosine distance` to `-(<#>)`, which is numerically equal for unit vectors.
- **[inferred]** This would also align the column with the inner-product machinery that a future hyperbolic column would need.
- Gate it on P1-style verification, and on checking the vector norms first.

**P5. PROPOSAL: Measure hubness on Vector's data (paper Table A6 method).**
- For a set of queries, count how often each record appears in top-k and compute the skewness of that count. Also report the fraction of records never retrieved (paper p. A9).
- High hubness would mean some records, for example generic notes, crowd out specific ones in every search.
- This could be added next to `RetrievalEvaluationService` (§1.6). The evaluation service is generic, so the hubness calculation would be a new deterministic function.

**P6. PROPOSAL: A hierarchy-sensitivity diagnostic modelled on SpecHR (paper p. A7).**
- Vector already holds explicit structure: relationships with `logical` and `evidentiary` categories (§1.7), and versioned typed records.
- Where a namespace has parent/child-like relations, for example a goal and its sub-tasks, or a topic and its notes, build queries whose correct answer is the specific child. Then measure how often a parent or sibling outranks it.
- This reuses the paper's *evaluation idea* without its model. It would show whether Vector actually suffers the "sibling or parent" confusion the paper targets (p. 1) before anyone invests in hyperbolic models.

**P7. PROPOSAL (experimental, optional): A side-car hyperbolic column, used only for re-ranking.**
- The closest architecture to Vector's existing hybrid path is the one in arXiv:2608.01450 (abstract only): "first applies BM25 lexical scoring, then re-ranks candidates using Lorentzian inner-product similarity".
- In Vector this could be: candidates from the current cosine and FTS hybrid, then a re-rank by Lorentzian inner product computed from a separate `hyperbolic_embedding vector(n)` column.
- For a candidate set of tens or hundreds of rows, no ANN index is needed. This sidesteps the HNSW construction concern in [paper.md §3.6](paper.md#36-approximate-nearest-neighbour-search-the-sign-flip-reduction-p-6).
- Prerequisites:
  - a locally hosted HyTE-H-style encoder (OPEN: weights);
  - a migration adding the column and its provenance fields, following the `prior_embedding` pattern in `036`;
  - an evaluation (P1, P5, P6) showing benefit on Vector's data.

**P8. PROPOSAL: If a hyperbolic ANN index is ever built, store sign-flipped vectors and use `vector_ip_ops`.**
- The query is passed unflipped and ordered by `<#>`, which returns the *negative* inner product, so ascending order is correct.
- **[inferred]** Query-to-document ranking would then equal Lorentzian ranking (paper p. 6).
- Graph construction would compare two flipped vectors, which is not Lorentzian ([paper.md §3.6](paper.md#36-approximate-nearest-neighbour-search-the-sign-flip-reduction-p-6)). Measure recall against exact search before relying on it (P1 method).

### 2.3 Effect on semantic link proposals

- **Scale.** `SemanticLinkProposalService` requires a threshold in [0, 1] and stores the similarity as assertion `confidence` (§1.5). A Lorentzian inner product is ≤ 1/K < 0 (paper p. 3; Lemma A.1, p. A1), and a geodesic distance is in [0, ∞). **[inferred]** Neither fits the current threshold or `confidence` semantics without an explicit, documented mapping.
  - **PROPOSAL:** if hyperbolic similarity is ever introduced, record the similarity *kind* (cosine / lorentz-ip / geodesic) in the proposal payload, and do not reuse `confidence` for a non-[0,1] quantity.
- **Direction.** The paper's radius signal suggests a possible use: proposing *directional* links, general to specific, from radius differences.
  - **[inferred, speculative]** The paper does not test link prediction or direction inference. Its only evidence for radius ordering is a 25-paragraph probe (p. A4) and the MeSH ranking results (p. 9).
  - **OPEN, not a proposal:** this would need its own evaluation.
- **Policy.** The service's policy, "it never treats similarity as a relationship fact" (line 57), stays appropriate whatever the geometry.

## 3. Open questions

1. **HNSW use.** Does the default `COALESCE` search use the HNSW index? Run `EXPLAIN` on a non-production database (§1.4).
2. **Vector norms.** Are the stored vectors unit-norm through OpenRouter? Run a read-only `vector_norm` check (§1.3).
3. **ANN fidelity.** What are Recall@k (HNSW vs exact) and hubness on Vector's real namespaces (P1, P5)?
4. **Hierarchy errors.** Do Vector users actually see parent and sibling confusions? Without a P6-style diagnostic there is no evidence either way.
5. **Model weights.** Will the HypRAG authors publish model weights? I found none from the authors (Hugging Face API search, 2026-12-13). Third-party repositories exist but are of unknown provenance.
6. **HNSW construction.** Does the HNSW construction concern ([paper.md §3.6](paper.md#36-approximate-nearest-neighbour-search-the-sign-flip-reduction-p-6)) degrade recall measurably? The paper's own Table 4 suggests recall comparable to Euclidean at 100k passages. That evidence comes from one dataset with unreported parameters.
7. **Retrieval contract.** Would a second geometry fit Vector's retrieval contract? `VectorSearchHit.score` is a single number with cosine semantics today (`src/core/contracts/SearchProvider.ts`). A mixed-geometry result set would need a documented score meaning.
