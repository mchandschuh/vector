# Vector search: HypRAG reference set

This folder documents one paper, *HypRAG: Hyperbolic Dense Retrieval for Retrieval Augmented Generation* (ICML 2026, PMLR 306:85524–85547). It also covers the concepts the paper builds on and what the paper means for Vector's use of pgvector.

## Files

| File | Contents |
|---|---|
| [paper.md](paper.md) | The paper: citation, problem, method, theory, experiments with every table transcribed, internal inconsistencies, limitations, BibTeX |
| [concepts-primer.md](concepts-primer.md) | Dense retrieval, distance operators, MIPS, HNSW/IVFFlat in pgvector, filtering, hubness, hyperbolic geometry (Poincaré/Lorentz), benchmarks (MTEB, RAGBench, RAGAS, BEIR, MS MARCO, MeSH) |
| [related-work.md](related-work.md) | Prior, concurrent and follow-up work: HyperbolicRAG, HERL, edge-device hyperbolic retrieval, hyperbolic nearest-neighbour search and LSH, and the paper's baselines |
| [vector-implications.md](vector-implications.md) | How Vector uses pgvector today, with file and line citations. What transfers and what doesn't. Proposals P1–P8 and open questions. |
| [references.md](references.md) | Every source with URL and how much of it was read (full, section, abstract, cited only, or not accessed) |

## How these files label claims

- **Quotes.** Quotations are exact. Paper citations give the PDF page; the appendix uses pages A1–A11.
- **[my calculation] / [my analysis] / [inferred].** Reasoning that is mine, not the source's.
- **PROPOSAL.** A suggestion only. Nothing here has been decided or implemented.
- **Read levels.** Most related works were read at the abstract level only, as recorded in references.md.

## One-page summary

**The paper's claim.** Text has hierarchical structure, from broad topics to specific entities. Euclidean embeddings cannot preserve that structure well, so retrievers confuse a specific document with its parent or sibling topics. The authors embed text in the **Lorentz model of hyperbolic space** instead (paper pp. 1–3).

**Method.**
- Two encoders:
  - **HyTE-FH** is a fully hyperbolic 149M-parameter transformer, trained through MLM, contrastive pre-training and fine-tuning.
  - **HyTE-H** puts a hyperbolic projection on top of a pretrained Euclidean encoder (pp. 4, 6–7).
- One new operator. The **Outward Einstein Midpoint (OEM)** pools token embeddings with extra weight x0^p on tokens far from the origin.
  - The paper proves that Euclidean averaging contracts toward the origin (Prop. 4.3).
  - It proves that OEM's radius is at least that of the standard Einstein midpoint for p ≥ 1 (Thm. 4.7) (pp. 4–5).
- One retrieval trick. Geodesic ranking equals ranking by the Lorentzian inner product. Negating each *document's* time coordinate turns that into an ordinary dot product, so FAISS or HNSW inner-product indexes can be used unchanged (p. 6).

**Headline results** (all quoted from the paper):
- MTEB mean (task): HyTE-FH 56.41 vs EucBERT 54.11 (Table 1).
- RAGBench averages (F/CR/AR): HyTE-FH 0.732 / 0.848 / 0.765 vs EucBERT 0.596 / 0.798 / 0.647 (Table 2).
- HyTE-H_bert 0.763 / 0.904 / 0.832, which is below Qwen-Embedding's 0.784 / 0.907 on F and CR (Table 3).
- MeSH hierarchy test: R@1 0.963 vs 0.810 (Table 5).
- HNSW recall vs exact search on 100k MS MARCO passages: 0.859 vs 0.795 at k=50 (Table 4).
- OEM vs Einstein midpoint: 56.41 vs 50.33 (Table 7).

**Caveats found while checking.** Several of the paper's statements do not match its own tables. These are listed in paper.md §5:
- "up to 29%" does not map uniquely to a table cell.
- "six out of seven" is five.
- "10%" is 12.1%.
- One table appears to have a mislabelled row.
- Two case-study numbers disagree.
- The hubness comparison changes model and pooling together.

The evaluation also has narrow foundations:
- The same 8B model generates and judges answers.
- Five of RAGBench's twelve subsets are used.
- The hierarchy benchmarks were built by the authors.
- There are no variance estimates.
- No file *name* in the public repository mentions HNSW, MeSH or hubness. I did not read every file.
- I found no official model weights.

I also think the claim that HNSW *graph construction* "correctly evaluates the Lorentzian inner product" after the sign-flip does not hold: two flipped documents compare as x0·y0 + x·y. This is my own analysis and untested (paper.md §3.6).

**What it means for Vector** (details in vector-implications.md):
- **Not directly adoptable.**
  - Vector uses unit-norm-by-design `text-embedding-3-small` vectors (unverified through OpenRouter). Those carry no radius, which is the paper's specificity signal.
  - Vector uses `vector_cosine_ops` / `<=>`, which discards the norm.
  - Vector's columns are fixed `vector(1536)`.
  - No official HyTE weights were found.
- **Adoptable now without changing the model**, as proposals:
  - Measure HNSW-vs-exact recall (P1).
  - Measure hubness (P5).
  - Build a parent/sibling confusion diagnostic like the paper's SpecHR from Vector's own relationships (P6).
- **Side finding (inferred from SQL, not EXPLAIN-verified).**
  - Vector's default vector search orders by `COALESCE(embedding, prior_embedding) <=> $1`, which probably cannot use either HNSW index. Default searches are then likely exact scans (P2).
  - Filtered HNSW searches run with `ef_search` = 40 and no iterative scan (P3).
  - This conflicts with `.docs/vector-deep-research-report.md:14`, which says the partial HNSW index is "aligned to default search behavior" (vector-implications.md §1.8).
  - The SQL migrations are in `src/core/storage/postgres/sql/`. There is no top-level `migrations/` directory.
- **If hyperbolic retrieval is explored later.**
  - The lowest-risk shape is a separate column used only to **re-rank** a candidate set by Lorentzian inner product (P7), which needs no ANN index.
  - Any ANN index would need sign-flipped vectors with `vector_ip_ops` (P8).
  - Semantic-link `confidence` must not reuse a non-[0,1] hyperbolic score.

## What could not be accessed or verified

- **OpenReview.** The forum (reviews, decision) returned a browser check and was not read.
- **arXiv version.** I did not compare arXiv v2 with the PMLR PDF.
- **Figures.** Figures 1–4 were not viewed as images.
- **Author name.** The PMLR metadata names "Zhitao Ying" and the PDF byline says "Rex Ying". I have not verified that they are the same person.
- **Indirect sources.** The OpenAI unit-length statement and the hubness paper's abstract came through a summarising fetch, not a direct read.
- **Not checked against the live database.** Whether Vector's stored vectors are unit-norm, and whether default searches use HNSW. Both need a read-only check against a database, which I did not touch.
