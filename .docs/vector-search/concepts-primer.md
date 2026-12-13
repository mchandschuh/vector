# Related-concepts primer

This primer covers the concepts a reader needs in order to follow the HypRAG paper and to assess it for Vector.

- Every factual claim names its source. Sources marked **(abstract only)** were read only at the level of their arXiv abstract or landing page.
- Explanations marked **[explanatory]** are my own textbook-level framing, written to connect the cited facts. They are not quotations.
- [references.md](references.md) lists every source and how much of it I read.

## 1. Dense retrieval and similarity functions

**Dense retrieval.** The HypRAG paper describes it this way: "Dense retrieval embeds queries and documents into a shared vector space and ranks candidates by similarity (e.g., dot product or cosine)" (HypRAG p. 2). It notes that bi-encoders "are widely used in this context due to their scalability with maximum inner product search" (HypRAG p. 2, citing Karpukhin et al., 2020, and Reimers & Gurevych, 2019).

**Distance operators in pgvector.** pgvector v0.8.2 supports "L2 distance, inner product, cosine distance, L1 distance, Hamming distance, and Jaccard distance". Its operators are:

- `<->` is L2 distance.
- `<#>` is "(negative) inner product".
- `<=>` is cosine distance.

The README explains: "`<#>` returns the negative inner product since Postgres only supports `ASC` order index scans on operators" (pgvector README, v0.8.2 tag, "Getting Started" and "Querying").

**Cosine vs inner product for unit vectors.**

- pgvector's README says: "If vectors are normalized to length 1 (like OpenAI embeddings), use inner product for best performance" (pgvector README, "Performance" section).
- OpenAI's embeddings guide FAQ says: "OpenAI embeddings have unit length, so you can compute cosine similarity with a dot product." It also says: "Cosine similarity and Euclidean distance rank matches in the same order". Both quotes were obtained through a WebFetch summary of https://developers.openai.com/api/docs/guides/embeddings, the redirect target of platform.openai.com/docs/guides/embeddings.
- **[explanatory]** For unit vectors, cosine similarity, dot product and negative L2 distance all produce the same ranking. A unit-norm embedding therefore carries **no information in its length**. This matters for HypRAG, because that paper puts "specificity" in the norm (radius).

**Maximum inner product search (MIPS).** This means finding the stored vector with the largest inner product with the query. Shrivastava & Li (2014) state that "the existing Locality Sensitive Hashing (LSH) framework is insufficient for solving MIPS" and propose asymmetric transformations so that "inner products, after independent asymmetric transformations, can be converted into the problem of approximate near neighbor search" (arXiv:1405.5869, abstract only).

- **[explanatory]** HypRAG's "sign-flip" (HypRAG p. 6) is also an *asymmetric* transformation. Documents get the time coordinate negated and queries do not, so the ordinary dot product equals the Lorentzian inner product.

## 2. Approximate nearest-neighbour (ANN) indexes

**HNSW (Hierarchical Navigable Small World graphs).** Malkov & Yashunin describe HNSW as an approach "based on navigable small world graphs with controllable hierarchy". It "incrementally builds a multi-layer structure consisting from hierarchical set of proximity graphs (layers) for nested subsets of the stored elements". The maximum layer of an element "is selected randomly with an exponentially decaying probability distribution". The authors call it a "general metric space search index" (arXiv:1603.09320, abstract only).

- **[explanatory]** Inner product is not a metric. Using HNSW for MIPS, which pgvector's `vector_ip_ops` and FAISS's inner-product metric both allow, goes outside the setting the HNSW abstract describes. I did not read the HNSW paper's body, so I cannot say what it states about non-metric similarities.

**HNSW in pgvector (v0.8.2 README, "HNSW").**

- "An HNSW index creates a multilayer graph. It has better query performance than IVFFlat (in terms of speed-recall tradeoff), but has slower build times and uses more memory."
- Operator classes: `vector_l2_ops`, `vector_ip_ops`, `vector_cosine_ops`, `vector_l1_ops`, `bit_hamming_ops`, `bit_jaccard_ops`. "Add an index for each distance function you want to use."
- Dimension limits for HNSW: "`vector` - up to 2,000 dimensions", "`halfvec` - up to 4,000 dimensions".
- Build options: "`m` - the max number of connections per layer (16 by default)" and "`ef_construction` - the size of the dynamic candidate list for constructing the graph (64 by default)".
- Query option: `hnsw.ef_search`, "the size of the dynamic candidate list for search (40 by default)".

**IVFFlat in pgvector.** IVFFlat is the other ANN index pgvector offers, with the same operator classes and `lists`/`probes` parameters (README "IVFFlat"). Its dimension limits are the same: "`vector` - up to 2,000 dimensions".

**Filtering and ANN (pgvector README, "Filtering" and "Iterative Index Scans").**

- "With approximate indexes, filtering is applied *after* the index is scanned. If a condition matches 10% of rows, with HNSW and the default `hnsw.ef_search` of 40, only 4 rows will match on average."
- "Starting with 0.8.0, you can enable iterative index scans, which will automatically scan more of the index until enough results are found (or it reaches `hnsw.max_scan_tuples` or `ivfflat.max_probes`)." The settings are `SET hnsw.iterative_scan = strict_order;` or `relaxed_order`.
- "If filtering by only a few distinct values, consider partial indexing."

**Exact search.** "By default, pgvector performs exact nearest neighbor search, which provides perfect recall." Also: "Unlike typical indexes, you will see different results for queries after adding an approximate index" (README "Indexing").

**FAISS.** Douze et al. describe FAISS as "a toolkit of indexing methods and related primitives used to search, cluster, compress and transform vectors" (arXiv:2401.08281, abstract only). HypRAG uses two FAISS indexes: `IndexFlatIP` (exact inner product) and `IndexHNSWFlat` (HNSW over uncompressed vectors) (HypRAG pp. 6, 8).

**Recall@k in the ANN sense.** In HypRAG Table 4, Recall@k is measured "against the exact top-k ground truth" (HypRAG p. 8). **[explanatory]** This is *index fidelity*: how much of the brute-force top-k the index returns. It is not *retrieval relevance*, which is measured against human relevance labels as in MS MARCO, BEIR or MTEB retrieval tasks.

**Hubness.** Radovanović, Nanopoulos & Ivanović, "Hubs in Space: Popular Nearest Neighbors in High-Dimensional Data", JMLR 11:2487–2531, 2010. Per the JMLR landing page (WebFetch summary, abstract paraphrased by the tool, not quoted), the paper studies points that appear among the k nearest neighbours of many other points, and shows that this skew increases with dimensionality.

HypRAG defines its measurement as follows: "for each document we count how often it appears in top-k lists across all queries and report the skewness S_N (higher = more severe hubness), together with the fraction of the corpus never retrieved" (HypRAG p. A9).

## 3. Hyperbolic geometry for embeddings

**Why hyperbolic.**

- Nickel & Kiela (2017) argue that "complex symbolic datasets often exhibit a latent hierarchical structure" while "state-of-the-art methods typically learn embeddings in Euclidean vector spaces, which do not account for this property". They embed into "an n-dimensional Poincaré ball" (arXiv:1705.08039, abstract only).
- HypRAG's framing: "Hyperbolic geometry resolves this tension through exponential volume growth, allowing general concepts to remain compact while specific documents spread outward" (HypRAG p. 2).

**Poincaré ball vs Lorentz (hyperboloid) model.**

- Nickel & Kiela (2018) "find that learning embeddings in the Lorentz model is substantially more efficient than in the Poincaré-ball model" (arXiv:1806.03417, abstract only).
- HypRAG uses the Lorentz model. Points are x ∈ R^{d+1} with ⟨x, x⟩_L = 1/K, x0 > 0, and ⟨x, y⟩_L = −x0·y0 + Σ xi·yi (HypRAG p. 3).
- **[explanatory]** The Lorentz model stores a d-dimensional hyperbolic point as d+1 numbers. The first number, the "time" coordinate x0, is determined by the others through the constraint.

**Geodesic distance.** d_K(x, y) = (1/√−K) · cosh⁻¹(K⟨x, y⟩_L) (HypRAG p. 3). Because cosh⁻¹ is increasing, and because K⟨x, y⟩_L ≥ 1 (HypRAG Lemma A.1, p. A1), ranking by geodesic distance is the same as ranking by the Lorentzian inner product, largest first. This is the basis of the MIPS reduction (HypRAG p. 6).

**Radius as specificity.** HypRAG defines the radial depth r(x) = x0 and states: "general concepts should lie near the origin while fine-grained entities should have larger radii" (HypRAG p. 4).

**Hyperbolic neural network layers.** Ganea, Bécigneul & Hofmann (2018) combine "the formalism of Möbius gyrovector spaces with the Riemannian geometry of the Poincaré model" to derive hyperbolic "multinomial logistic regression, feed-forward and recurrent neural networks" (arXiv:1805.09112, abstract only).

HypRAG instead builds on Lorentz-model components:

- the Lorentz linear layer from Hypformer (Yang et al., KDD 2024);
- Lorentzian residual connections (He et al., KDD 2025);
- LorentzMLR (Bdeir et al., ICLR 2024);
- the HyperCore framework (He, Yang & Ying, arXiv:2504.08912).

All four are cited in HypRAG pp. 3, 6 and 7. I did not read Hypformer, the residual-connection paper or LorentzMLR. For HyperCore I read only the abstract.

**Einstein midpoint.** The paper calls it "the canonical barycenter in hyperbolic space (Gulcehre et al., 2019)", with points weighted by the Lorentz factor λ_i = x_{i,0} (HypRAG p. 5). HypRAG's OEM adds an extra weight x_{i,0}^p (HypRAG p. 5). See [paper.md §3.4](paper.md).

**Ollivier–Ricci curvature.** HypRAG calls it "a measure of local geometry where negative values indicate tree-like branching" (HypRAG p. 2, citing Ni et al., 2019, *Scientific Reports*). I did not read Ni et al.

## 4. Embedding training

**Contrastive learning with InfoNCE.** HypRAG uses InfoNCE (Oord et al., 2018) with in-batch negatives and, in the fine-tuning stage, hard negatives (HypRAG p. 6). Its similarity is "the negative geodesic distance" rather than cosine.

**nomic-embed recipe.** Nussbaum et al. describe nomic-embed-text-v1 as "the first fully reproducible, open-source, open-weights, open-data, 8192 context length English text embedding model". They state that it "outperforms both OpenAI Ada-002 and OpenAI text-embedding-3-small on the short-context MTEB benchmark and the long context LoCo benchmark" (arXiv:2402.01613, abstract only). HypRAG states that it follows nomic-embed's data curation and three-stage training (HypRAG pp. 6).

**ModernBERT.** Warner et al. introduce ModernBERT, "Trained on 2 trillion tokens with a native 8192 sequence length" (arXiv:2412.13663, abstract only). It is the base model of HyTE-H_bert (HypRAG p. 7).

## 5. Benchmarks and metrics used by the paper

**MTEB.** "MTEB spans 8 embedding tasks covering a total of 58 datasets and 112 languages." The authors "find that no particular text embedding method dominates across all tasks" (Muennighoff et al., arXiv:2210.07316, abstract only; EACL 2023). This is the original 2022/2023 version. HypRAG used "the English part" (p. 7) and reports seven task types in Table A2 (p. A8). I did not determine which MTEB version or task list HypRAG used.

**RAGBench.**

- The abstract calls it "the first comprehensive, large-scale RAG benchmark dataset of 100k examples", covering "five unique industry-specific domains". It introduces "the TRACe evaluation framework" (Friel, Belyi & Sanyal, arXiv:2407.11005, abstract only).
- Its Hugging Face dataset card lists 12 configurations: covidqa, cuad, delucionqa, emanual, expertqa, finqa, hagrid, hotpotqa, msmarco, pubmedqa, tatqa and techqa (dataset card YAML). HypRAG used five of them (p. 7).
- HypRAG scored RAGBench with **RAGAS** metrics, not with TRACe (p. 7).

**RAGAS.** Es et al. describe it as "a framework for reference-free evaluation of Retrieval Augmented Generation (RAG) pipelines", with metrics usable "without having to rely on ground truth human annotations" (arXiv:2309.15217, abstract only). **[explanatory]** RAGAS scores are produced by an LLM judge. In HypRAG the judge is the same Llama-3.1-8B-Instruct model that generates the answers (p. 7).

**BEIR.** BEIR uses "18 publicly available datasets from diverse text retrieval tasks and domains". Its authors found that "BM25 is a robust baseline" and that "dense and sparse-retrieval models are computationally more efficient but often underperform other approaches" (Thakur et al., arXiv:2104.08663, abstract only). HypRAG fine-tunes on BEIR training splits (p. 6).

**MS MARCO.** The dataset contains "1,010,916 anonymized questions" and "8,841,823 passages" (Bajaj et al., arXiv:1611.09268, abstract only). HypRAG uses a 100k-passage subset with 6,980 dev queries for its ANN and hubness experiments (pp. 8, A9). It does not say how the subset was sampled.

**MeSH.** HypRAG describes MeSH as "an authoritative hierarchy of roughly 30,000 biomedical descriptors maintained by the U.S. National Library of Medicine", "organized as a tree with up to 13 depth levels" (HypRAG p. A7). I did not verify these figures against NLM documentation.

## 6. RAG pipeline concepts

- **RAG** grounds LLM output in retrieved documents (Lewis et al., 2020, cited at HypRAG p. 1; I did not read it).
- **Graph-based RAG.** HyperbolicRAG's abstract says "Graph-based RAG enhances structural reasoning by introducing explicit relational organization that enables information propagation across semantically connected text units" (arXiv:2511.18808, abstract only).
- **Hybrid lexical + vector search with Reciprocal Rank Fusion (RRF).** The pgvector README suggests combining pgvector with Postgres full-text search, using "Reciprocal Rank Fusion or a cross-encoder to combine results" (README "Hybrid Search"). The linked pgvector-python example `examples/hybrid_search/rrf.py` computes `1.0 / (k + rank)` per list using SQL `RANK()`, which starts at 1, with `k = 60` (read via raw GitHub).
