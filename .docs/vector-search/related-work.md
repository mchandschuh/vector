# Related work and comparisons

This file places HypRAG among prior and competing work. Except for HypRAG itself, every source below was read **at the abstract level only**, unless the entry says otherwise. Comparisons drawn across papers are marked **[my comparison]**. They are not claims made by either paper.

## 1. What HypRAG says about its neighbours

HypRAG's own related-work section is §2, pp. 2–3.

- **HELM (He et al., NeurIPS 2025).** HypRAG describes HELM as "a family of hyperbolic language models that operate entirely in hyperbolic space, but these models target text generation rather than retrieval" (p. 2). I did not read HELM.
- **HyperbolicRAG (Cao et al., arXiv:2511.18808).** HypRAG describes it as follows: it "projects embeddings into the Poincaré ball to encode hierarchical depth within a static, pre-built knowledge graph, using dual-space retrieval that fuses Euclidean and hyperbolic rankings. However, HyperbolicRAG relies on Euclidean encoders to produce the initial embeddings, leaving the fundamental geometric mismatch" (p. 2). HypRAG calls this work concurrent (p. 3).
- **Post-retrieval RAG methods.**
  - HypRAG names three: "Self-RAG (Asai et al., 2024) and CRAG (Yan et al., 2024) use learned critics to filter or re-rank evidence, while GraphRAG (Han et al., 2024) leverages knowledge graphs for structured subgraph retrieval".
  - It positions itself as complementary: "These approaches operate downstream of the embedding space and are complementary to ours geometric [sic] approach" (pp. 2–3).
- **Euclidean dense retrievers.** HypRAG cites two groups (p. 2):
  - contrastive bi-encoders: Gao et al., 2021 (SimCSE); Xiong et al., 2021; Wang et al., 2022; Li et al., 2023; Nussbaum et al., 2025;
  - decoder-only LLM embedders: Muennighoff et al., 2024; Lee et al., 2024; Zhang et al., 2025 (Qwen3 Embedding).

  It argues that "most retrievers remain reliant on inner products or distances in Euclidean geometry—an inductive bias often misaligned with the hierarchical structure of language" (p. 2).

## 2. Foundational hyperbolic-representation work

| Work | What its abstract says | Relation to HypRAG |
|---|---|---|
| Nickel & Kiela 2017, *Poincaré Embeddings* (arXiv:1705.08039) | Embeds symbolic data "into an n-dimensional Poincaré ball", which allows "parsimonious representations of symbolic data by simultaneously capturing hierarchy and similarity" | Establishes the hierarchy argument HypRAG relies on. HypRAG does not cite this paper in the reference list I read (pp. 10–13). **[observed]** |
| Nickel & Kiela 2018, *Lorentz model* (arXiv:1806.03417) | "learning embeddings in the Lorentz model is substantially more efficient than in the Poincaré-ball model" | Supports the choice of the Lorentz model. Also not in HypRAG's reference list. **[observed]** |
| Ganea et al. 2018, *Hyperbolic Neural Networks* (arXiv:1805.09112) | Derives hyperbolic MLR, feed-forward and recurrent layers in the Poincaré model; "hyperbolic sentence embeddings either outperform or are on par with their Euclidean variants on textual entailment and noisy-prefix recognition tasks" | Cited by HypRAG for the contraction of Euclidean aggregation (p. 4) |
| HyperCore (He, Yang & Ying, arXiv:2504.08912) | "a comprehensive open-source framework that provides core modules for constructing hyperbolic foundation models", including "a hybrid Graph RAG with a hyperbolic graph encoder" | HypRAG's implementation framework (p. 7). The authors overlap. |

## 3. Hyperbolic retrieval and RAG: concurrent and follow-up work

| Work | Date (arXiv) | What its abstract says | Comparison to HypRAG **[my comparison]** |
|---|---|---|---|
| **HyperbolicRAG** (Cao, Wang, Li, Zhou, Yang; arXiv:2511.18808) | v1 2025-11-24 | "a depth-aware representation learner that embeds nodes within a shared Poincare manifold", "an unsupervised contrastive regularization that enforces geometric consistency across abstraction levels", and "a mutual-ranking fusion mechanism that jointly exploits retrieval signals from Euclidean and hyperbolic spaces" | It works on a graph-RAG knowledge graph and uses the Poincaré model with Euclidean encoders. HypRAG instead trains hyperbolic text encoders and uses the Lorentz model. Menglin Yang is an author on both. |
| **Real-Time Hybrid Retrieval in Hyperbolic Space for RAG on Edge Devices** (Chakrabarti; arXiv:2608.01450) | v1 2026-08-02 | "projects pretrained word embeddings into hyperbolic space through a learned HyTE-H transformation"; "a two-stage pipeline that first applies BM25 lexical scoring, then re-ranks candidates using Lorentzian inner-product similarity"; on five BEIR datasets, "SciFact, NFCorpus, ArguAna, SciDocs, and FiQA", it reports "NDCG@10 scores of 0.654, 0.304, 0.342, 0.150, and 0.217 respectively" | A follow-up that reuses the HyTE-H idea. It uses the Lorentzian inner product only for **re-ranking BM25 candidates**, with no ANN index. This architecture maps closely onto a Postgres FTS + re-rank design (see [vector-implications.md](vector-implications.md)). I have not checked whether its authors relate to the HypRAG authors. |
| **HERL: Elastic Representations via Hyperbolic Geometry** (Kaushik, Chakraborty, Ratha, Govindaraju; arXiv:2611.11001) | v1 2026-11-07; arXiv comment "Accepted at NeurIPS 2026" | "learning dimension-adaptive embeddings (compression and expansion) through a lightweight adaptor without retraining the base encoder"; "We train a simple MLP to downsample the representations before projecting them onto a Lorentzian" | Another "keep the Euclidean encoder, add a hyperbolic head" approach, aimed at size-adaptive embeddings rather than RAG. It is not cited by HypRAG; the dates make that impossible. A web-search summary attributed retrieval-time ablation results to HERL, but those claims are **not** in the abstract and I did not verify them. |

## 4. Nearest-neighbour search in hyperbolic space (competing approaches to HypRAG §ANN)

| Work | What its abstract says | Comparison **[my comparison]** |
|---|---|---|
| Wu & Charikar, *Nearest Neighbor Search for Hyperbolic Embeddings* (arXiv:2009.00836, 2020) | "We present efficient algorithmic solutions that build upon established methods for nearest neighbor search in Euclidean space, allowing for easy adoption and integration with existing systems. We prove theoretical guarantees" | The same goal as HypRAG's sign-flip, reusing Euclidean ANN, but with stated guarantees. HypRAG does not cite it (reference list, pp. 10–13). **[observed]** |
| Deng, Gao, Lu, Luo, Xin, *Locality Sensitive Hashing in Hyperbolic Space* (arXiv:2603.19724; arXiv comment "socg 2026 paper") | "we present the first LSH construction native to hyperbolic space"; ρ ≤ 1/c for d = 2 and ρ ≤ 1.59/c for d ≥ 3, with lower bound ρ ≥ 1/c² | Native hyperbolic hashing with guarantees. Not cited by HypRAG. |
| Shrivastava & Li, *Asymmetric LSH for MIPS* (arXiv:1405.5869, 2014) | "inner products, after independent asymmetric transformations, can be converted into the problem of approximate near neighbor search" | The general idea that asymmetric query/document transforms reduce one search problem to another. HypRAG's sign-flip is a simple instance. |
| Malkov & Yashunin, *HNSW* (arXiv:1603.09320) | A "general metric space search index" | HypRAG relies on HNSW with an inner-product similarity. HypRAG does not cite the HNSW paper or the FAISS paper in its reference list. **[observed]** |

The paper's search claim and my concern about it are in [paper.md §3.6](paper.md#36-approximate-nearest-neighbour-search-the-sign-flip-reduction-p-6). In short, query-to-document ranking after the sign-flip is exact, but doc-to-doc comparisons during HNSW construction are not Lorentzian. That concern is my analysis and is untested.

## 5. Euclidean baselines in the paper

| Baseline | Source of description | Note |
|---|---|---|
| EucBERT | HypRAG p. 7 | In-house; "the same architecture and training setup" as HyTE-FH. Not publicly released as far as I found. |
| gte-multilingual-base | HypRAG p. 7, cites Zhang et al. 2024 (mGTE, EMNLP Industry) | Not read |
| KaLM-embedding-multilingual-mini-v1 | HypRAG p. 7, cites Hu et al. 2025 (arXiv:2501.01028) | Not read |
| embeddinggemma-300m | EmbeddingGemma abstract (arXiv:2509.20354): "EmbeddingGemma (300M) achieves state-of-the-art results" and "outperforms prior top models, both proprietary and open, with fewer than 500M parameters" | Abstract only |
| Qwen-Embedding | Qwen3 Embedding abstract (arXiv:2506.05176): "a spectrum of model sizes (0.6B, 4B, 8B)" | HypRAG does not say which size was used |
| ModernBert* | HypRAG Table 3 and Table A2 ("Euclidean equivalent of HyTE") | Its exact identity (for example, which checkpoint) is not stated in the text I read |

Neither OpenAI's `text-embedding-3-small`, which is Vector's default model, nor any other API embedding model is among HypRAG's baselines. **[observed]** HypRAG gives no direct evidence about how a hyperbolic retriever compares to the model Vector uses today.

## 6. Where HypRAG sits

**[my comparison]**

- **Versus Euclidean dense retrieval.** HypRAG changes the *geometry of the embedding model*. Retrieval infrastructure is unchanged in the paper's account: MIPS works through the sign-flip.
- **Versus graph RAG (GraphRAG, HyperbolicRAG).** HypRAG uses no explicit graph. Hierarchy has to be *learned* from text into the radius. Graph-RAG methods use a *given* structure.
- **Versus post-retrieval correction (Self-RAG, CRAG, cross-encoders).** HypRAG is upstream of these and, by its own description, complementary to them.
- **Versus native hyperbolic ANN (Wu & Charikar; hyperbolic LSH).** HypRAG takes a pragmatic route: an unchanged Euclidean index. It offers no guarantees and gives only one empirical recall table.
