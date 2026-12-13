# References

Every source used in this folder is listed below, with how much of it I actually read. All access dates are 2026-12-13.

The "Read" column uses these levels:

- **Full**: the whole document was read. For the HypRAG paper, the PDF was converted to text and read page by page. Figures were not viewed as images.
- **Section**: only the named sections were read.
- **Abstract**: the arXiv API abstract or the landing-page summary only.
- **WebFetch summary**: content came through a summarising fetch tool. Quotes are as the tool returned them and may be less reliable than a direct read.
- **Cited only**: seen in the HypRAG reference list or another source, but not opened.
- **Not accessed**: the fetch failed.

## Primary paper

| # | Source | URL | Read |
|---|---|---|---|
| 1 | Madhu, H., Bui, N., Maatouk, A., Tassiulas, L., Krishnaswamy, S., Yang, M., Ganguly, S., Srinivasan, K., Ying, Z. (PMLR) / Ying, R. (PDF byline). *HypRAG: Hyperbolic Dense Retrieval for Retrieval Augmented Generation.* Proceedings of the 43rd International Conference on Machine Learning, PMLR 306:85524–85547, 2026. | https://proceedings.mlr.press/v306/madhu26a.html | Landing page: **Full** (raw HTML: abstract, BibTeX, meta tags) |
| 1a | Same paper, PDF (24 pages) | https://raw.githubusercontent.com/mlresearch/v306/main/assets/madhu26a/madhu26a.pdf | **Full** (text extraction, all pages) |
| 1b | Same paper, arXiv:2602.07739 (v2) | https://arxiv.org/abs/2602.07739 | **Abstract** only. The arXiv PDF was not compared with the PMLR version. |
| 1c | OpenReview forum | https://openreview.net/forum?id=w6FXg6d6My | **Not accessed**: browser-verification page returned |
| 1d | ICML 2026 virtual poster page | https://icml.cc/virtual/2026/poster/60847 | **WebFetch summary** (title, "Poster", session time) |
| 1e | HypRAG code repository | https://github.com/Graph-and-Geometric-Learning/HypRAG | **Section**: GitHub API metadata, full file tree, `README.md`, `src/contrastors/eval_ragas.py`. `eval_mteb_hyperbolic.py` and `hyperbolic_loss.py` were downloaded but only grepped. The rest of the repository was not read. |
| 1f | Hugging Face model search ("HyTE", "hyprag", author "Graph-and-Geometric-Learning") | https://huggingface.co/api/models?search=HyTE | **Full** (API JSON). No official weights found. |

## Vector-search infrastructure

| # | Source | URL | Read |
|---|---|---|---|
| 2 | pgvector README at tag v0.8.2 | https://github.com/pgvector/pgvector/blob/v0.8.2/README.md (fetched raw) | **Section**: Getting Started, Querying, Indexing, HNSW, IVFFlat (limits), Filtering, Iterative Index Scans, Hybrid Search, the Performance line on normalised vectors. Grepped the rest. |
| 3 | pgvector-python RRF example | https://github.com/pgvector/pgvector-python/blob/master/examples/hybrid_search/rrf.py | **Section** (grepped lines with rank/k) |
| 4 | Malkov, Y. A., Yashunin, D. A. *Efficient and robust approximate nearest neighbor search using Hierarchical Navigable Small World graphs.* arXiv:1603.09320 | https://arxiv.org/abs/1603.09320 | **Abstract** |
| 5 | Douze, M., et al. *The Faiss library.* arXiv:2401.08281 | https://arxiv.org/abs/2401.08281 | **Abstract** |
| 6 | Shrivastava, A., Li, P. *Asymmetric LSH (ALSH) for Sublinear Time Maximum Inner Product Search (MIPS).* arXiv:1405.5869 | https://arxiv.org/abs/1405.5869 | **Abstract** |
| 7 | Wu, X., Charikar, M. *Nearest Neighbor Search for Hyperbolic Embeddings.* arXiv:2009.00836 | https://arxiv.org/abs/2009.00836 | **Abstract** |
| 8 | Deng, C., Gao, J., Lu, K., Luo, F., Xin, C. *Locality Sensitive Hashing in Hyperbolic Space.* arXiv:2603.19724 (SoCG 2026 per arXiv comment) | https://arxiv.org/abs/2603.19724 | **Abstract** |
| 9 | Radovanović, M., Nanopoulos, A., Ivanović, M. *Hubs in Space: Popular Nearest Neighbors in High-Dimensional Data.* JMLR 11:2487–2531, 2010 | https://www.jmlr.org/papers/v11/radovanovic10a.html | **WebFetch summary** of the landing page. The abstract was paraphrased by the tool, not quoted. |
| 10 | OpenAI embeddings guide (FAQ: unit length; 1536 default for text-embedding-3-small) | https://developers.openai.com/api/docs/guides/embeddings (redirect from https://platform.openai.com/docs/guides/embeddings) | **WebFetch summary** (two passes over a 158k-character page) |

## Hyperbolic representation learning

| # | Source | URL | Read |
|---|---|---|---|
| 11 | Nickel, M., Kiela, D. *Poincaré Embeddings for Learning Hierarchical Representations.* arXiv:1705.08039 | https://arxiv.org/abs/1705.08039 | **Abstract** |
| 12 | Nickel, M., Kiela, D. *Learning Continuous Hierarchies in the Lorentz Model of Hyperbolic Geometry.* arXiv:1806.03417 | https://arxiv.org/abs/1806.03417 | **Abstract** |
| 13 | Ganea, O.-E., Bécigneul, G., Hofmann, T. *Hyperbolic Neural Networks.* arXiv:1805.09112 (NeurIPS 2018) | https://arxiv.org/abs/1805.09112 | **Abstract** |
| 14 | He, N., Yang, M., Ying, R. *HyperCore.* arXiv:2504.08912 | https://arxiv.org/abs/2504.08912 | **Abstract** |
| 15 | Yang, M., et al. *Hypformer.* KDD 2024, doi:10.1145/3637528.3672039 | https://doi.org/10.1145/3637528.3672039 | **Cited only** (HypRAG p. 13) |
| 16 | He, N., Yang, M., Ying, R. *Lorentzian residual neural networks.* KDD 2025, doi:10.1145/3690624.3709292 | https://doi.org/10.1145/3690624.3709292 | **Cited only** (HypRAG p. 11) |
| 17 | He, N., et al. *HELM: Hyperbolic large language models via mixture-of-curvature experts.* NeurIPS 2025 | https://openreview.net/forum?id=RnbJPkakkm | **Cited only** (HypRAG p. 11) |
| 18 | Gulcehre, C., et al. *Hyperbolic attention networks.* ICLR 2019 | https://openreview.net/forum?id=rJxHsjRqFQ | **Cited only** (HypRAG p. 11) |
| 19 | Zhu, Y., et al. *HyperText: Endowing FastText with hyperbolic geometry.* Findings of EMNLP 2020 | https://aclanthology.org/2020.findings-emnlp.104/ | **Cited only** (HypRAG p. 13) |
| 20 | Bdeir, A., Schwethelm, K., Landwehr, N. *Fully hyperbolic convolutional neural networks for computer vision* (LorentzMLR). ICLR 2024 | https://openreview.net/forum?id=ekz1hN5QNh | **Cited only** (HypRAG p. 10) |
| 21 | Ni, C.-C., Lin, Y.-Y., Luo, F., Gao, J. *Community detection on networks with Ricci flow.* Scientific Reports 9, 2019 | (no URL in HypRAG reference list) | **Cited only** (HypRAG p. 12) |

## Hyperbolic retrieval / RAG: related and follow-up

| # | Source | URL | Read |
|---|---|---|---|
| 22 | Cao, L., Wang, R., Li, J., Zhou, Z., Yang, M. *HyperbolicRAG: Enhancing Retrieval-Augmented Generation with Hyperbolic Representations.* arXiv:2511.18808 | https://arxiv.org/abs/2511.18808 | **Abstract** |
| 23 | Chakrabarti, A. *Real-Time Hybrid Retrieval in Hyperbolic Space for Retrieval-Augmented Generation on Edge Devices.* arXiv:2608.01450 | https://arxiv.org/abs/2608.01450 | **Abstract** |
| 24 | Kaushik, A. R., Chakraborty, R., Ratha, N., Govindaraju, V. *Elastic Representations via Hyperbolic Geometry* (HERL). arXiv:2611.11001 (arXiv comment: "Accepted at NeurIPS 2026") | https://arxiv.org/abs/2611.11001 | **Abstract** |

## Benchmarks, datasets, metrics

| # | Source | URL | Read |
|---|---|---|---|
| 25 | Muennighoff, N., Tazi, N., Magne, L., Reimers, N. *MTEB: Massive Text Embedding Benchmark.* arXiv:2210.07316 (EACL 2023) | https://arxiv.org/abs/2210.07316 | **Abstract** |
| 26 | Friel, R., Belyi, M., Sanyal, A. *RAGBench.* arXiv:2407.11005 | https://arxiv.org/abs/2407.11005 | **Abstract** |
| 26a | RAGBench dataset card | https://huggingface.co/datasets/rungalileo/ragbench (raw README) | **Section** (YAML config list) |
| 27 | Es, S., James, J., Espinosa-Anke, L., Schockaert, S. *Ragas.* arXiv:2309.15217 (EACL 2024 demos) | https://arxiv.org/abs/2309.15217 | **Abstract** |
| 28 | Thakur, N., et al. *BEIR.* arXiv:2104.08663 | https://arxiv.org/abs/2104.08663 | **Abstract** |
| 29 | Bajaj, P., et al. *MS MARCO.* arXiv:1611.09268 | https://arxiv.org/abs/1611.09268 | **Abstract** |
| 30 | Medical Subject Headings (MeSH), U.S. National Library of Medicine | https://www.nlm.nih.gov/mesh/ | **Not accessed**. Figures about MeSH are quoted from HypRAG p. A7 only. |

## Embedding models (baselines and training recipe)

| # | Source | URL | Read |
|---|---|---|---|
| 31 | Nussbaum, Z., Morris, J. X., Duderstadt, B., Mulyar, A. *Nomic Embed.* arXiv:2402.01613 | https://arxiv.org/abs/2402.01613 | **Abstract** |
| 32 | Warner, B., et al. *ModernBERT* ("Smarter, Better, Faster, Longer"). arXiv:2412.13663 | https://arxiv.org/abs/2412.13663 | **Abstract** |
| 33 | Zhang, Y., et al. *Qwen3 Embedding.* arXiv:2506.05176 | https://arxiv.org/abs/2506.05176 | **Abstract** |
| 34 | Vera, H. S., et al. *EmbeddingGemma.* arXiv:2509.20354 | https://arxiv.org/abs/2509.20354 | **Abstract** |
| 35 | Zhang, X., et al. *mGTE.* EMNLP 2024 Industry | (no URL in HypRAG reference list) | **Cited only** |
| 36 | Hu, X., et al. *KaLM-Embedding.* arXiv:2501.01028 | https://arxiv.org/abs/2501.01028 | **Cited only** |
| 37 | Weerawardhena, S., et al. *Llama-3.1-foundationai-securityllm-8b-instruct technical report.* arXiv:2508.01059 | https://arxiv.org/abs/2508.01059 | **Cited only**. HypRAG cites it for "Llama-3.1-8B-Instruct"; see paper.md §4.1. |

## Embedding-training works named by HypRAG (cited only)

| # | Source | Read |
|---|---|---|
| 43 | Oord, A. v. d., Li, Y., Vinyals, O. *Representation learning with contrastive predictive coding* (InfoNCE). arXiv:1807.03748 | **Cited only** |
| 44 | Reimers, N., Gurevych, I. *Sentence-BERT.* EMNLP-IJCNLP 2019, https://aclanthology.org/D19-1410/ | **Cited only** |
| 45 | Gao, T., Yao, X., Chen, D. *SimCSE.* EMNLP 2021, https://aclanthology.org/2021.emnlp-main.552/ | **Cited only** |
| 46 | Xiong, L., et al. *Approximate nearest neighbor negative contrastive learning for dense text retrieval.* ICLR 2021, https://openreview.net/forum?id=zeFrfgyZln | **Cited only** |
| 47 | Wang, L., et al. *Text embeddings by weakly-supervised contrastive pre-training.* arXiv:2212.03533 | **Cited only** |
| 48 | Li, Z., et al. *Towards general text embeddings with multi-stage contrastive learning.* arXiv:2308.03281 | **Cited only** |
| 49 | Muennighoff, N., et al. *Generative representational instruction tuning.* HypRAG gives the venue as "The Thirteenth International Conference on Learning Representations, 2024" | **Cited only** |
| 50 | Lee, C., et al. *NV-Embed.* arXiv:2405.17428 | **Cited only** |
| 51 | Nussbaum, Z., Morris, J. X., Mulyar, A., Duderstadt, B. *Nomic embed: Training a reproducible long context text embedder.* TMLR 2025, https://openreview.net/forum?id=IPmzyQSiQE. This is the version HypRAG cites. I read the arXiv abstract (#31), not the TMLR version. | **Cited only** |
| 52 | Nussbaum, Z., Duderstadt, B. *Training sparse mixture of experts text embedding models.* arXiv:2502.07972 | **Cited only** (HypRAG cites it for the batch size and hard-negative mining, p. 6) |

## RAG methods named by HypRAG (cited only)

| # | Source | Read |
|---|---|---|
| 38 | Lewis, P., et al. *Retrieval-augmented generation for knowledge-intensive NLP tasks.* NeurIPS 2020 | **Cited only** |
| 39 | Asai, A., et al. *Self-RAG.* ICLR 2024, https://openreview.net/forum?id=hSyW5go0v8 | **Cited only** |
| 40 | Yan, S.-Q., et al. *Corrective retrieval augmented generation.* arXiv:2401.15884 | **Cited only** |
| 41 | Han, H., et al. *Retrieval-augmented generation with graphs (GraphRAG).* arXiv:2501.00309 | **Cited only** |
| 42 | Karpukhin, V., et al. *Dense passage retrieval for open-domain question answering.* EMNLP 2020 | **Cited only** |

## Vector repository files read (local)

- `docker/postgres/Dockerfile`, `compose.yaml` (grepped)
- `src/core/storage/postgres/sql/001_init.sql` (lines 1–100), `002_indexes.sql` (lines 1–30, plus grep), `035_derived_retrieval_documents.sql`, `036_embedding_migration_retention.sql`, `055_vector_operations.sql` (head)
- `src/core/search/PostgresSearchProvider.ts` (full)
- `src/core/retrieval/SemanticLinkProposalService.ts` (full)
- `src/core/retrieval/RetrievalEvaluationService.ts` (full)
- `src/core/contracts/SearchProvider.ts` (lines 1–60)
- `src/commands/search.command.ts` (grepped, and lines 195–235)
- `src/core/embeddings/OpenRouterEmbeddingProvider.ts` (grepped, and lines 186–206)
- `src/core/config/configTypes.ts`, `src/core/config/resolveConfig.ts` (grepped)
- `.docs/vector-deep-research-report.md` (headings, grep, and lines 796–1004)

## Discarded

A web-search result summary made three claims that are not used here:

- It described HERL (#24) as "late 2025". The arXiv API gives v1 as 2026-11-07, which contradicts this.
- It said HypRAG "does not appear to address graph-based indexes like HNSW". HypRAG Table 4 contradicts this.
- It attributed specific retrieval-time ablation results to HERL. These do not appear in the HERL abstract, and I did not verify them.
