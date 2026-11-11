# B0004-03 — Rerun P8-18 and classify the next blocker

## Contract

Rerun the strict disposable PostgreSQL/Git P8-18 fixture after the matrix and bounded
event receipt are ready.

RUN USING THE REAL PROVIDERS AND MAKE REAL LLM/CLINE CALLS.

Classify the outcome as one of:

- profile/model/provider incompatibility;
- restricted Cline tool/session configuration incompatibility;
- SDK error-reporting defect with provider cause still unavailable;
- infrastructure/provider availability blocker;
- corrected and proven P8-18 C3 path.

Only the final classification may determine the next implementation. C3–C5 remain
unproven unless their named durable assertions pass.

## Evidence

- Strict provider-free negative control.
- Strict explicit live PostgreSQL/Git audit with B0003 trace and bounded error receipt.
- Teardown/absence proof and updated Phase 8 ledger.

## Status

Proven for the corrected real C3 path, not for whole P8-18 success. A fresh explicit isolated
PostgreSQL/Git run loaded installed `@cline/sdk`, sent traced `POST` requests to
`openrouter.ai/api/v1/chat/completions`, received HTTP 200 responses, emitted a real Cline tool
call and `cline_sdk_response` (`Clarification proposed.`), and passed C3-B2/C3-B3/C3-B4. The prior
empty SDK error was concretely diagnosed: OpenAI-compatible routing rejects the literal manifest
operation ID `sdlc.clarification-author.ask@1` because its `.`/`@` punctuation is not legal in a
provider tool name. The adapter now supplies a deterministic provider-safe alias and keeps the
original ID inside the host-authorized closure. Fresh container/data teardown passed. C4/C5 remain
unproven at the subsequent `SDLC_CLARIFICATION_QUESTION_NOT_OPEN` human-answer/successor boundary.