# Phase 05 retrieval evaluation methodology (P5B-11)

The fixed JSON gold fixture has one exact configuration and an ordered list of cases. Each
case declares a stable case ID, known relevant record IDs, optional all-support IDs for a
multi-hop answer, the ranked IDs produced by the evaluated retrieval configuration, total
context tokens, and relevant context tokens. The generic runner does not execute search or
infer relevance; callers provide these observable inputs.

At `k`, per-case precision is relevant returned IDs divided by `k`; recall is relevant
returned IDs divided by known relevant IDs; nDCG uses binary relevance and log2 rank discount.
Multi-hop all-support recall is 1 only when every declared support ID appears in top `k`.
Context-token efficiency is relevant context tokens divided by total context tokens (1 when
the total is zero). The result reports arithmetic means across cases.

Every internal `retrieval-evaluation-result` record persists the exact configuration:
embedding provider/model/version, fusion method, all bounds, and `k`, alongside metrics and
evaluation time. Repeated runs with byte-equivalent gold inputs/configuration must produce
identical metrics; record IDs/timestamps are provenance and not metric inputs.