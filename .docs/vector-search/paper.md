# HypRAG: Hyperbolic Dense Retrieval for Retrieval Augmented Generation

This is a reference summary of the paper. It is based on the PMLR proceedings PDF, which I read in full (all 24 pages: 9 pages of main text, then references, then appendix pages A1–A11). Page numbers below are the PDF's printed page numbers: main text is 1–9, references 10–13, appendix A1–A11.

- Quotations are exact. They come from `pdftotext` extraction of the PDF, so mathematical typesetting is sometimes flattened.
- Text marked **[my calculation]**, **[my analysis]** or **[inference]** is mine, not the paper's.
- I did not inspect the figures as images. Figures are described only from their captions and from what the text says about them.
- I did not read the arXiv version (arXiv:2602.07739v2). It may differ from the PMLR version.

## 1. Bibliographic record

| Field | Value | Source |
|---|---|---|
| Title | HypRAG: Hyperbolic Dense Retrieval for Retrieval Augmented Generation | PMLR page `citation_title` meta tag; PDF title |
| Authors (PMLR page) | Hiren Madhu, Ngoc Bui, Ali Maatouk, Leandros Tassiulas, Smita Krishnaswamy, Menglin Yang, Sukanta Ganguly, Kiran Srinivasan, Zhitao Ying | PMLR page `citation_author` meta tags |
| Authors (PDF byline) | Hiren Madhu, Ngoc Bui, Ali Maatouk, Leandros Tassiulas, Smita Krishnaswamy, Menglin Yang, Sukanta Ganguly, Kiran Srinivasan, Rex Ying | PDF p. 1 |
| Name difference | The PMLR page lists the last author as "Zhitao Ying" and the PDF byline gives "Rex Ying". I have not verified that these are the same person. Both names are reported verbatim. | — |
| Affiliations | "Yale University, USA", "Hong Kong University of Science and Technology (Guangzhou), China", "NetApp, USA" | PDF p. 1 footnote |
| Venue | "Proceedings of the 43 rd International Conference on Machine Learning, Seoul, South Korea. PMLR 306, 2026." | PDF p. 1 footnote |
| Series | Proceedings of Machine Learning Research, volume 306, ISSN 2640-3498 | PMLR page meta tags |
| Pages | 85524–85547 | PMLR page `citation_firstpage` / `citation_lastpage` |
| PMLR publication date (meta tag) | 2026/09/29 | PMLR page `citation_publication_date` |
| Presentation | "Poster", "Thu, Jul 9, 2026 • 10:30 AM – 12:15 PM KST" | ICML virtual page (via WebFetch) |
| Editors | Zhang, Tong; Dudik, Miroslav; Jaggi, Martin; Agarwal, Alekh; Li, Sharon; Schuurmans, Dale; Zhu, Jerry; Berkenkamp, Felix; Dong, Hanze; Bietti, Alberto | BibTeX `editor` field in the PMLR page HTML |
| PMLR citation line | "PMLR 306:85524-85547, 2026." | PMLR page HTML |
| Code | https://github.com/Graph-and-Geometric-Learning/HypRAG | Abstract |
| PDF | https://raw.githubusercontent.com/mlresearch/v306/main/assets/madhu26a/madhu26a.pdf | PMLR page `citation_pdf_url` |
| Preprint | arXiv:2602.07739 (v1 submitted 2026-02-08; v2 is the latest the arXiv API returned) | arXiv API. I read only the abstract of the preprint. |
| Keywords (PDF metadata) | "Language models, RAG, Retrieval, Non-euclidean foundation models, Geometric deep learning" | `pdfinfo` |

The PMLR page has an OpenReview link (https://openreview.net/forum?id=w6FXg6d6My). The fetch got a browser-verification page instead of the forum, so I could not read any reviews or the decision.

### Abstract (verbatim, from the PMLR HTML page)

> Embedding geometry plays a fundamental role in retrieval quality, yet dense retrievers for retrieval-augmented generation (RAG) remain largely confined to Euclidean space. However, natural language exhibits hierarchical structure from broad topics to specific entities that Euclidean embeddings fail to preserve, causing semantically distant documents to appear spuriously similar and increasing hallucination risk. To address these limitations, we introduce hyperbolic dense retrieval, developing two model variants in the Lorentz model of hyperbolic space: HyTE-FH, a fully hyperbolic transformer, and HyTE-H, a hybrid architecture projecting pre-trained Euclidean embeddings into hyperbolic space. To prevent representational collapse during sequence aggregation, we introduce the Outward Einstein Midpoint, a geometry-aware pooling operator that provably preserves hierarchical structure. On MTEB, HyTE-FH outperforms equivalent Euclidean baselines, while on RAGBench, HyTE-H achieves up to 29% gains over Euclidean baselines in context relevance and answer relevance using substantially smaller models than current state-of-the-art retrievers. Our analysis also reveals that hyperbolic representations encode document specificity through norm-based separation—with over 20% radial increase from general to specific concepts—a property absent in Euclidean embeddings, underscoring the critical role of geometric inductive bias in faithful RAG systems. The code is available at: https://github.com/Graph-and-Geometric-Learning/HypRAG

## 2. Problem and motivation

The paper argues that dense retrievers inherit Euclidean geometry "from standard neural networks rather than from language structure itself" (p. 1, §1). It also argues that language is hierarchical, and that "Euclidean spaces struggle to represent such branching hierarchies due to polynomial volume growth (He et al., 2025b), introducing shortcuts between hierarchically distinct regions that distort semantic relationships" (p. 1).

The failure mode it targets in retrieval: "a query about a specific subtopic may retrieve documents from sibling or parent categories that share similarity but lack the required specificity" (p. 1).

The empirical motivation is in Figure 1B. The authors computed Ollivier–Ricci curvature "on graphs built from MS MARCO document embeddings". They used three models: "Linq Embed Mistral, LLaMA Nemotron 8B, Qwen3 Embedding 4B". They report that "curvature distributions are predominantly negative (Figure 1B), providing empirical evidence that retrieval-relevant embeddings exhibit intrinsic hyperbolic structure" (p. 2). The paper does not give the graph-construction details for this analysis, such as the k-NN graph, k, or the corpus size, in the text I read.

## 3. Method

### 3.1 Geometry: the Lorentz model (§3.1, p. 3)

- Embeddings live in "d-dimensional hyperbolic space H^d_K with constant negative curvature K < 0 using the Lorentz (hyperboloid) model". This is the upper sheet of the hyperboloid in R^{d+1}, defined by ⟨x, x⟩_L = 1/K and x0 > 0.
- The Lorentzian inner product is ⟨x, y⟩_L = −x0·y0 + Σ_{i=1..d} xi·yi.
- Geodesic distance is d_K(x, y) = (1/√−K) · cosh⁻¹(K⟨x, y⟩_L). The paper says this "is a monotone function of the Lorentzian inner product" (p. 3).
- Exponential and logarithmic maps "are used only where necessary for gradient-based updates" (p. 3).

### 3.2 Hyperbolic transformer components (§3.2, pp. 3–4)

- **Lorentz linear layer (HLT).** Cited to Yang et al., 2024 (Hypformer). Maps L^{K1,n} → L^{K2,m}.
- **Hyperbolic LayerNorm.** Euclidean LayerNorm is applied to the spatial components, then re-projected.
- **Lorentz residual connection.** Cited to He et al., 2025d.
- **Hyperbolic self-attention.** Weights come from a softmax over *squared geodesic distances*, ν_{i,j} ∝ exp(−d²_K(q_i, k_j)/√m). Aggregation uses a Lorentzian weighted midpoint, with weights λ_j = v_{j,0} (the "Lorentz factor"). The paper says this "prioritizes geodesic proximity rather than angular similarity" (p. 4).

### 3.3 The two models (§4.1, p. 4; Figure 2)

- **HyTE-FH** ("Hyerbolic [sic] Text Encoder, Fully Hyperbolic", p. 2) is fully hyperbolic end to end.
- **HyTE-H** (Hybrid) "projects pretrained Euclidean representations into hyperbolic space, which allows hyperbolic geometry to be leveraged with a strong initialization and avoiding the need to train a fully hyperbolic encoder from scratch" (p. 4).
- Size: "All three models, HyTE-FH, HyTE-H, and EucBERT, share the same architecture, each containing 149M parameters with 12 transformer layers and 768-dimensional embeddings" (p. 7).
  - The paper does not say whether "768-dimensional" counts the Lorentz time coordinate, which would mean 767 spatial dimensions plus 1, or 768 plus 1. **Unverified.**

### 3.4 Pooling: why naive pooling fails, and the Outward Einstein Midpoint (§4.2–4.3, pp. 4–5)

- **Definition 4.2 (Radial depth).** r(x) = x0. "ordering by x0 is equivalent to ordering by intrinsic hyperbolic distance from the origin" (p. 4). "Semantically, radial depth encodes concept specificity: general concepts should lie near the origin while fine-grained entities should have larger radii" (p. 4).
- **Proposition 4.3 (Euclidean Mean Contracts).** Take the Euclidean mean of points on the hyperboloid and project it back. Its radius is at most the mean radius: r(m_Euc) ≤ (1/n) Σ r(x_i), "with equality if and only if all x_i are identical" (p. 4). Proof in Appendix A.2 (p. A1).
- **Proposition 4.5 (Implicit Radial Weighting is Insufficient).** The standard Einstein midpoint weights points by λ_i = x_{i,0}. That weight grows as exp(√−K ρ), while hyperbolic volume grows as exp((d−1)√−K ρ). So the Lorentz-factor weighting "undercompensates ... by a factor of exp((d−2)√−K ρ)" (p. 5). Proof in Appendix A.3 (p. A2).
- **Outward Einstein Midpoint (OEM).** Define φ_p(x_i) = x_{i,0}^p with p > 0. Then
  m^OEM_{K,p} = Σ (w_i φ_p(x_i)) λ_i x_i / Σ (w_i φ_p(x_i)) λ_i, "followed by reprojection onto the hyperboloid" (p. 5).
  Here w_i ≥ 0 are optional attention weights.
- **Theorem 4.6 (OEM Pre-Projection Bound).** For p ≥ 0, the OEM's pre-projection time coordinate is at least the weighted mean radius r̄_w. The proof uses Chebyshev's sum inequality (p. 5; Appendix A.4, pp. A2–A3).
- **Theorem 4.7 (OEM Outward Bias).** "for all p ≥ 1, r(m^OEM_{K,p}) ≥ r(m^Ein_K)" (p. 5). Proof in Appendix A.5 (pp. A3–A4).
  - **[my analysis]** The Appendix A.5 argument for the denominator is informal. It says that "As weights concentrate on fewer points (larger q), the sum decreases toward 1" (p. A4), but it gives no inequality proving that this decrease is monotone. I have not checked the proof rigorously. Treat Theorem 4.7 as the authors' claim.
  - **[my analysis]** The theorem is stated for p ≥ 1, but the proof's monotonicity argument is for any q ≥ 0. The paper uses p = 1.0 (p. 9).
- **Complexity.** OEM "requires O(nd) time and O(d) memory, identical in order to standard mean pooling or the Einstein midpoint" (p. A6).

### 3.5 Training (§4.4, p. 6)

The method follows the nomic-embed recipe (Nussbaum et al., 2025) in three stages. All objectives use geodesic-based similarity.

1. **Hyperbolic masked language modelling** with a LorentzMLR head. "Only HyTE-FH is trained on MLM, while for HyTE-H we choose a pre-trained Euclidean model as the MLM base" (p. 6). Data: "the high-quality 2023 Wikipedia dump" (p. 6).
2. **Contrastive pre-training.** InfoNCE with "similarity defined as the negative geodesic distance s(q, d) = − d_K(q, d)", and "a large batch size of 16384" (p. 6). Data: "approximately 235 million text pairs curated and filtered as described in (Nussbaum et al., 2025)" (p. 6).
3. **Contrastive fine-tuning** with mined hard negatives, on "the training splits of the BEIR benchmark" (p. 6).

Ablation in Table A3 (p. A8): geodesic distance in the loss beats the Lorentz inner product. The Lorentz inner product scores 52.59 / 51.60 and geodesic distance scores 56.41 / 53.75 (Mean(Task) / Mean(TaskType)).

### 3.6 Approximate nearest-neighbour search: the "sign-flip" reduction (p. 6)

This is the part of the paper most relevant to a pgvector-based system. The paragraph is headed "Approximate Nearest Neighbor Search" and is part of §4.4, on p. 6. The paper's own cross-reference on p. A6 places it there: "after the sign-flip reduction described in Sec. 4.4".

> "Hyperbolic nearest-neighbor search in the Lorentz model reduces cleanly to maximum inner product search (MIPS) over a simple transformation of the embeddings. The geodesic distance (Section 3), d_K(x, y) = 1/√−K arccosh(K⟨x, y⟩_L), is monotone in the Lorentzian inner product ⟨x, y⟩_L, so ranking by hyperbolic proximity is equivalent to ranking by ⟨x, y⟩_L." (p. 6)

> "negating each document's time coordinate (x0 → −x0) turns this into the standard dot product x0 y0 + x⊤ y, reducing hyperbolic ranking to MIPS on the sign-flipped embeddings. Exact retrieval thus runs through FAISS IndexFlatIP unmodified, and graph-based methods such as HNSW work out of the box: HNSW builds its proximity graph from pairwise comparisons alone, and each comparison on the sign-flipped embeddings correctly evaluates the Lorentzian inner product, so the graph topology faithfully reflects hyperbolic neighborhoods. HyTE is therefore a drop-in replacement for Euclidean encoders in any existing retrieval stack." (p. 6)

**[my analysis, untested]** The direction of the reduction is correct.

- K < 0, and by Lemma A.1 (p. A1) K⟨x, y⟩_L ≥ 1. So a larger (less negative) ⟨x, y⟩_L means a smaller distance, and the nearest neighbour is the maximiser of ⟨x, y⟩_L.
- With the query left unflipped and each stored document flipped to (−x0, x), the ordinary dot product is −q0·x0 + q·x = ⟨q, x⟩_L. So query-to-document ranking is exact.

**[my analysis, untested]** The claim about *graph construction* does not seem to follow.

- When an HNSW index inserts a document, it compares that document with documents already stored. If both stored vectors are sign-flipped, their dot product is (−x0)(−y0) + x·y = x0·y0 + x·y. That is simply the ordinary Euclidean dot product of the *original* points. It equals ⟨x, y⟩_L + 2·x0·y0, which is not the Lorentzian inner product.
- For a fixed inserted point, this quantity favours candidates with large x0, which are far from the origin. So it is not monotone in hyperbolic distance.
- The graph would then be built on a different proximity than the one used at query time. That may or may not matter in practice. The paper's Table 4 recall numbers (below) are the empirical evidence either way. I have not run an experiment, and the paper does not describe how documents were inserted.

### 3.7 RAG inference (p. 6; Appendix B, p. A4)

- The top-k documents are concatenated "verbatim, without re-ranking or compression" (p. A4).
- The context size is fixed: "we fix the retrieval context window size to 5 for all models" (p. 7).
- Prompt template (p. A4): "Based on the following context, answer the question. Context: {Doc[0], Doc[1], ..., Doc[|C|]} Question: {query} Answer:". The extraction shows letter-spaced text, which I have normalised.

## 4. Experiments

### 4.1 Setup (§5.1, pp. 6–7)

- **Benchmarks.**
  - "the English part" of MTEB.
  - RAGBench, using five component datasets: "CovidQA, Cuad, Emanual, DelucionQA, and ExpertQA" (p. 7).
  - Scope: the RAGBench Hugging Face dataset card lists 12 configurations (covidqa, cuad, delucionqa, emanual, expertqa, finqa, hagrid, hotpotqa, msmarco, pubmedqa, tatqa, techqa). The paper uses 5 of them.
  - The paper does not say, in the text I read, which split or how many examples per dataset were evaluated.
- **Metrics.** MTEB mean scores across tasks and across task types. RAG scores use RAGAS: Faithfulness, Context Relevance and Answer Relevance (p. 7).
- **Generator and judge.** "For generation and judging, we use Llama-3.1-8B-Instruct (Weerawardhena et al., 2025)" (p. 7). Two things to note:
  - The cited reference is "Llama-3.1-foundationai-securityllm-8b-instruct technical report" (p. 12). That is a different model's report from what the text names. This is a citation inconsistency in the paper.
  - The same 8B model generates the answers and judges them.
- **Baselines.**
  - EucBERT is "a fully Euclidean equivalent ... using the same architecture and training setup" (p. 7).
  - HyTE-H_Euc is a hybrid initialised from EucBERT.
  - HyTE-H_bert is fine-tuned from modernbert-base. It is compared with gte-multilingual-base, KaLM-embedding-multilingual-mini-v1 and embeddinggemma-300m, described as "state-of-the-art embedding models smaller than 500M parameters" (p. 7).
  - Table 3 also includes "ModernBert*" and "Qwen-Embedding". These are not in that list, and the paper does not give Qwen-Embedding's size. The Qwen3 Embedding arXiv abstract lists sizes "0.6B, 4B, 8B". I read only the abstract, so I do not know which one was used.
- **Implementation.** HyperCore (He et al., 2025e) on NVIDIA H100 GPUs (p. 7).

### 4.2 MTEB (Table 1, p. 6)

| Model | Mean (Task) | Mean (TaskType) |
|---|---|---|
| EucBERT | 54.11 | 51.31 |
| HyTE-H_Euc | 54.57 | 53.71 |
| HyTE-FH | 56.41 | 53.75 |

The text says: "HyTE-FH achieves the highest mean score across tasks (56.41), outperforming both EucBERT (54.11) and HyTE-HEuc (54.57)" (p. 7).

### 4.3 RAGBench, controlled comparison (Table 2, p. 7)

F = Faithfulness, CR = Context Relevance, AR = Answer Relevance.

| Model | Avg F | Avg CR | Avg AR | CovidQA F/CR/AR | Cuad F/CR/AR | Emanual F/CR/AR | DelucionQA F/CR/AR | ExpertQA F/CR/AR |
|---|---|---|---|---|---|---|---|---|
| EucBERT | 0.596 | 0.798 | 0.647 | 0.685 / 0.863 / 0.582 | 0.654 / 0.644 / 0.641 | 0.642 / 0.646 / 0.674 | 0.525 / 0.968 / 0.679 | 0.475 / 0.872 / 0.662 |
| HyTE-H_Euc | 0.706 | 0.814 | 0.739 | 0.708 / 0.868 / 0.668 | 0.787 / 0.652 / 0.710 | 0.679 / 0.835 / 0.814 | 0.737 / 0.857 / 0.773 | 0.623 / 0.859 / 0.728 |
| HyTE-FH | 0.732 | 0.848 | 0.765 | 0.764 / 0.916 / 0.694 | 0.747 / 0.674 / 0.752 | 0.660 / 0.807 / 0.704 | 0.789 / 0.906 / 0.861 | 0.702 / 0.936 / 0.814 |

The table rows were taken from the `-layout` extraction, which keeps rows and columns aligned. The bold marking ("Best results in bold") is not recoverable from text extraction.

### 4.4 RAGBench, against public embedding models (Table 3, p. 7)

| Model | Avg F | Avg CR | Avg AR | CovidQA | Cuad | Emanual | DelucionQA | ExpertQA |
|---|---|---|---|---|---|---|---|---|
| ModernBert* | 0.617 | 0.748 | 0.632 | 0.656 / 0.895 / 0.537 | 0.632 / 0.709 / 0.746 | 0.567 / 0.715 / 0.639 | 0.655 / 0.665 / 0.518 | 0.575 / 0.758 / 0.718 |
| GTE | 0.659 | 0.701 | 0.650 | 0.695 / 0.840 / 0.538 | 0.733 / 0.599 / 0.779 | 0.546 / 0.608 / 0.686 | 0.648 / 0.725 / 0.549 | 0.672 / 0.731 / 0.698 |
| Gemma | 0.603 | 0.735 | 0.684 | 0.685 / 0.760 / 0.497 | 0.724 / 0.600 / 0.778 | 0.555 / 0.884 / 0.687 | 0.612 / 0.643 / 0.705 | 0.442 / 0.791 / 0.755 |
| KaLM-mini-v1 | 0.624 | 0.719 | 0.591 | 0.656 / 0.787 / 0.528 | 0.742 / 0.789 / 0.716 | 0.565 / 0.776 / 0.616 | 0.553 / 0.581 / 0.573 | 0.607 / 0.666 / 0.522 |
| Qwen-Embedding | 0.784 | 0.907 | 0.814 | 0.808 / 0.955 / 0.747 | 0.825 / 0.738 / 0.806 | 0.838 / 0.973 / 0.852 | 0.701 / 0.881 / 0.840 | 0.748 / 0.988 / 0.824 |
| HyTE-H_bert | 0.763 | 0.904 | 0.832 | 0.797 / 0.974 / 0.755 | 0.760 / 0.683 / 0.804 | 0.688 / 0.943 / 0.899 | 0.829 / 0.965 / 0.871 | 0.739 / 0.958 / 0.834 |
| HyTE-H_Qwen | 0.803 | 0.934 | 0.845 | 0.832 / 1.000 / 0.747 | 0.886 / 0.855 / 0.960 | 0.826 / 0.963 / 0.764 | 0.809 / 0.987 / 0.822 | 0.666 / 0.863 / 0.931 |

Per-dataset cells are F / CR / AR.

### 4.5 Concept-level hierarchy (Figure 4, p. 8; Appendix C, pp. A4–A5)

- For HyTE-FH: "radii increasing monotonically from Level 1 (2.902) to Level 5 (3.488, +20.2%)" (p. 8).
- For the fine-tuned hybrid: "The fine-tuned hybrid increases from 116.9 to 146.7" (p. 8).
- For the Euclidean baselines: "Baselines maintain constant norms across levels or decreases norm by 30%" (p. 8).
- **Probe set size.** The probe is a synthetic five-level hierarchy, "Science → Mathematics → Algebra → Linear Algebra → Linear Transformations", with "five independent paragraphs" per level (p. A4). **[my calculation]** That is 25 documents in total.
- **Inconsistency.** §5.2 describes the radii as "distances from the origin in the Poincaré ball" (p. 8), but the models are defined in the Lorentz model. The paper does not say which conversion was used.

### 4.6 ANN retrieval on MS MARCO (Table 4, p. 9; text p. 8)

Setup: "MS MARCO (100k passages, 6,980 dev queries) with FAISS IndexHNSWFlat, applying the sign-flip conversion to HyTE-FH" (p. 8).

| k | HyTE-FH Recall@k | EucBERT Recall@k |
|---|---|---|
| 1 | 0.917 | 0.913 |
| 10 | 0.906 | 0.891 |
| 50 | 0.859 | 0.795 |
| 100 | 0.750 | 0.707 |

- **What the metric measures.** Recall@k here is "against the exact top-k ground truth" (p. 8). It measures how faithfully HNSW reproduces each model's *own* exact search. It does **not** measure relevance to the queries.
- **Gaps.** "HyTE-FH beats EucBERT at every k (by 6.4 points at k=50 and 4.3 at k=100)" (p. 8). **[my calculation]** 0.859 − 0.795 = 0.064 and 0.750 − 0.707 = 0.043, which agrees.
- **Latency.** "running 3x faster (0.09 vs. 0.29 ms)" (p. 8). These numbers are in the prose only. Table 4 has no latency column, although its caption says "3× lower latency".
- **Build time.** "build times are identical ( 10 s)". A symbol before "10 s" was lost in text extraction and is **unreadable** here.
- **HNSW parameters.** The paper does not report M, efConstruction or efSearch in the text I read.
- **Authors' explanation.** The authors attribute the result to OEM: "its outward bias produces well-separated embeddings with greater radial spread, giving the HNSW graph a more tree-like structure with fewer spurious shortcuts" (p. 8). This is their explanation. It is not separately tested.

### 4.7 MeSH hierarchy-sensitive retrieval (Tables 5–6, p. 9; Appendix E, p. A7)

- **Construction.** 300 queries, with "the article title as the query and the abstract as the retrieval target". Distractors are parent, grandparent, sibling and random abstracts. Evaluation is zero-shot (p. A7).
- **SpecHR** is "the fraction of queries for which the correct-depth target abstract is ranked above every ancestor-level (parent or grandparent) document in the candidate set" (p. A7).

Table 5:

| Model | SpecHR | R@1 | R@5 | MRR |
|---|---|---|---|---|
| EucBERT | 0.883 | 0.810 | 0.963 | 0.878 |
| HyTE-FH | 0.970 | 0.963 | 0.990 | 0.976 |

Table 6 (top-1 breakdown):

| Model | Target | Sibling | Parent | Grandparent | Random |
|---|---|---|---|---|---|
| EucBERT | 81.0% | 7.0% | 7.0% | 1.0% | 4.0% |
| HyTE-FH | 96.3% | 1.7% | 1.7% | 0.0% | 0.3% |

- The candidate-pool size per query (how many distractors of each type) is not stated in the text I read.
- This benchmark was built by the authors. The comparison is only HyTE-FH against EucBERT, the in-house baseline. No public embedding model is included.

### 4.8 Pooling ablation (Table 7, p. 9) and p-sensitivity (Table A5, p. A8)

| Pooling | Mean (Task) | Mean (TaskType) |
|---|---|---|
| Naive Pooling | 47.07 | 45.61 |
| CLS Token | 49.33 | 48.90 |
| Einstein Midpoint | 50.33 | 47.19 |
| OEM | 56.41 | 53.75 |

| p | Mean (Task) | Mean (TaskType) |
|---|---|---|
| 0.0 | 50.33 | 47.19 |
| 1.0 | 56.41 | 53.75 |
| 2.0 | 53.76 | 51.13 |

The text says p = 0 drops Mean(Task) "by 6.1 points" and p = 2.0 "by 2.6 points" (p. A8). **[my calculation]** 56.41 − 50.33 = 6.08 and 56.41 − 53.76 = 2.65, which agrees.

### 4.9 Hubness (Table A6, p. A9)

MS MARCO, 100k passages, 6,980 queries, k = 10.

| Model | Pooling | S_N (k=10) | % corpus never retrieved |
|---|---|---|---|
| HyTE-FH | CLS | 141.4 | 97.45% |
| EucBERT | Mean | 71.3 | 74.30% |
| HyTE-FH | OEM (ours) | 17.0 | 61.60% |

"OEM reduces skewness by 4× over Euclidean mean pooling" (p. A9). **[my calculation]** 71.3 / 17.0 ≈ 4.19.

### 4.10 Runtime (Table A1, p. A6)

The setup is "End-to-end latency (encoding + retrieval) for 32 queries over 100k documents on a single H100 GPU".

| Model | Latency (ms, 32 queries) |
|---|---|
| EucBERT | 15.21 |
| HyTE-H (Euc) | 17.30 |
| HyTE-FH | 22.48 |

- The authors say HyTE-FH's overhead "is entirely in encoding rather than retrieval" and reflects "the current absence of optimized CUDA kernels" (p. A6).
- **Complexity claims.** Encoding is O(L(n²d + nd²)) and retrieval is O(|D| d), "the same asymptotic computational complexity as a Euclidean transformer-based retriever" (p. A6).

### 4.11 Context size (Table A4, p. A8)

| Model | F (\|C\|=5) | CR (5) | AR (5) | F (\|C\|=10) | CR (10) | AR (10) |
|---|---|---|---|---|---|---|
| Gemma | 0.603 | 0.735 | 0.684 | 0.756 | 0.846 | 0.836 |
| HyTE-FH | 0.732 | 0.848 | 0.765 | 0.770 | 0.912 | 0.784 |
| HyTE-H | 0.763 | 0.904 | 0.832 | 0.787 | 0.913 | 0.847 |

### 4.12 Case study (Appendix F.1, pp. A9–A11)

This is a single query from the Emanual dataset, "What is the feature of Bixby guide?", comparing HyTE-H, GTE and Gemma. It is anecdotal: one query.

## 5. Internal inconsistencies found while checking the paper

Each item below gives the paper's words, the table values, and the effect. Arithmetic is **[my calculation]**.

1. **"Up to 29%" (abstract).** The paper does not say which comparison produces 29%.
   - The only cell I can match is HyTE-H_bert vs GTE on average CR: 0.904 / 0.701 = +29.0%.
   - Other Table 3 comparisons exceed 29%. HyTE-H_bert vs KaLM-mini-v1 on average AR is 0.832 / 0.591 = +40.8%. HyTE-H_Qwen vs KaLM on AR is +43.0%.
   - Effect: the headline figure does not map uniquely to a table cell.
2. **Table 3 vs its text.** The text says "HyTE-Hbert consistently outperforms strong Euclidean embedding baselines across all metrics" (p. 8).
   - HyTE-H_bert is *below* Qwen-Embedding on average F (0.763 vs 0.784) and average CR (0.904 vs 0.907).
   - The claim holds only against the sub-500M baselines named on p. 7, and Qwen-Embedding is not one of them.
3. **Table 2 per-dataset leads.** The text says "HyTE-FH leads on CovidQA, Cuad, DelucionQA, and ExpertQA" (p. 7).
   - On Cuad, HyTE-H_Euc has the higher F (0.787 vs 0.747).
   - On DelucionQA, EucBERT has the highest CR (0.968, vs HyTE-FH 0.906).
   - Effect: "leads" is true for some metrics only.
4. **Table 7 "10% improvement".** The text says OEM improves over the Einstein midpoint "with a 10% improvement" (p. 9).
   - The relative gains are 56.41 / 50.33 = +12.1% (Task) and 53.75 / 47.19 = +13.9% (TaskType).
   - The absolute gains are 6.08 and 6.56 points.
   - Effect: the paper understates its own number. This is a precision issue, not a favourable error.
5. **Table 7 text.** The text says "We compare two pooling strategies ... CLS token pooling and OEM pooling" (p. 9), but the table has four rows.
6. **Table A2 (p. A8).**
   - The text says HyTE-H "ranks first in six out of seven task categories". By the table it is first in **five**. It is behind on Pair Class. (83.82 vs ModernBert-embed* 83.84) and on Summ. (30.87 vs HyTE-H_Euc 36.45).
   - The text discusses HyTE-FH, but **no row in Table A2 is labelled HyTE-FH**.
   - The row labelled "HyTE-Hbert" (56.41 / 53.75) is identical to HyTE-FH's numbers in Table 1. I cannot tell whether this is a mislabel or a coincidence, and I have not resolved it.
   - Two facts point towards a mislabel, without proving one:
     - The text says HyTE-FH takes "second place" in clustering. In the table, the second-highest clustering score (41.95, behind HyTE-H's 44.83) is the row labelled HyTE-Hbert.
     - Table A4's HyTE-H row at |C|=5 (0.763 / 0.904 / 0.832) equals Table 3's HyTE-H_bert averages. So "HyTE-H" in Table A4 appears to mean HyTE-H_bert, while "HyTE-H" in Table A2 is a separate row (59.89).
   - Table A2 also shows "ModernBert-embed*" (described as the "Euclidean equivalent of HyTE") at 58.32 Mean(Task). That is higher than HyTE-FH's 56.41 in Table 1. Table 1 omits this row.
7. **Table A4 text.**
   - The text calls HyTE-H "the fully hyperbolic HyTE-H model" (p. A8), but HyTE-H is the hybrid.
   - The text says Gemma at |C|=10 "still falls short", but Gemma's AR at |C|=10 (0.836) is higher than HyTE-FH's (0.784).
   - The text says "HyTE-FH also improves with increased context, while HyTE-H remains comparatively stable ... This suggests that fully hyperbolic retrieval is less sensitive to context expansion". This attributes stability to the "fully hyperbolic" model when the stable one is HyTE-H.
8. **Table A7 vs JSON (pp. A10–A11).** Table A7 gives Gemma CR = 1.0. The JSON block for Gemma gives `"context_relevance": 0.5`.
9. **Appendix F.1.**
   - The text says "We identify four distinct outcomes" (p. A9) but describes three.
   - "Emanuel dataset" [sic] (p. A9) should be Emanual.
10. **Table A6 confound.** The headline "4×" compares EucBERT + Mean against HyTE-FH + OEM. Model and pooling change together, so the table cannot attribute the reduction to OEM alone. There is no EucBERT + OEM or HyTE-FH + Mean row.

## 6. Limitations

### 6.1 Limitations the paper states

- The encoding overhead of HyTE-FH is attributed to "the current absence of optimized CUDA kernels" (p. A6).
- p must be tuned. "larger p over-amplifying peripheral tokens" (p. 9).

### 6.2 Further limitations I observed

These are **[my analysis]**.

- **Single generator/judge.** The same 8B model generates and judges via RAGAS, and there is no human evaluation.
- **Fixed context size.** RAG results use |C| = 5. The only other size reported is |C| = 10, in Table A4 and for three models.
- **Unreported scale.** The paper does not give the number of RAGBench examples evaluated, or the variance or number of seeds. No confidence intervals are reported anywhere in the tables I read.
- **Custom benchmarks.** The hierarchy and MeSH benchmarks were built by the authors. The concept probe has 25 paragraphs.
- **Narrow ANN test.** It uses one library (FAISS), one index type (HNSWFlat), one corpus size (100k) and unreported HNSW parameters. Recall is measured against each model's own exact search.
- **Graph construction.** See §3.6 for the concern about HNSW graph construction under the sign-flip.
- **Code release.**
  - **[observed]** The code repository's last push was 2026-01-29 (GitHub API `pushed_at`). The PMLR PDF was created 2026-05-28 (`pdfinfo` CreationDate).
  - **[observed]** No file name in the repository tree contains "hnsw", "mesh" or "hubness".
  - **[observed]** In `src/contrastors/eval_ragas.py`, the default hyperbolic retriever (`--hyp_distance` default `squared_lorentz`) ranks by brute force over all documents in numpy. The Euclidean path uses `faiss.IndexFlatIP` with L2 normalisation.
  - **[inference]** The camera-ready ANN, MeSH and hubness experiments may postdate the public code. I did not read every file in the repository.
- **Model weights.** I found no released model weights from the authors.
  - A Hugging Face API search for author `Graph-and-Geometric-Learning` returned an empty list.
  - Searches for "HyTE" and "hyprag" returned only third-party repositories of unknown provenance (`SeifAI/hyte-fh-ckpts`, `zimplex/hyprag-attnres-checkpoints`), which I did not inspect.
  - Result: official weights were not found. That is not proof that they are unavailable.

## 7. BibTeX (as given on the PMLR page)

The `editor` and `abstract` fields are omitted here. The editor list is in §1.

```bibtex
@InProceedings{pmlr-v306-madhu26a,
  title =     {{H}yp{RAG}: Hyperbolic Dense Retrieval for Retrieval Augmented Generation},
  author =    {Madhu, Hiren and Bui, Ngoc and Maatouk, Ali and Tassiulas, Leandros and Krishnaswamy, Smita and Yang, Menglin and Ganguly, Sukanta and Srinivasan, Kiran and Ying, Zhitao},
  booktitle = {Proceedings of the 43rd International Conference on Machine Learning},
  pages =     {85524--85547},
  year =      {2026},
  volume =    {306},
  series =    {Proceedings of Machine Learning Research},
  publisher = {PMLR},
  url =       {https://proceedings.mlr.press/v306/madhu26a.html}
}
```

The citation key `pmlr-v306-madhu26a` is the one in the page's BibTeX block.
