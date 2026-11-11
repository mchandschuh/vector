# B0005-03 — Prove verbose local P8-19 diagnostics

## Contract

Run the existing strict P8-19 durable fixture with explicit verbose diagnostics against a fresh
disposable PostgreSQL/Git/OpenRouter environment. Prove bounded visible clarification and Python
tool content plus no credential/auth leakage and full teardown.

## Evidence

- fresh-process PostgreSQL/Git/live-provider audit;
- log inspection for verbose fields and credential absence;
- container/data-directory absence after cleanup.

## Status

Proven by fresh audit `/tmp/b0005-p819-verbose-live-1789838870.log` using a unique disposable
PostgreSQL container/data directory, isolated Git fixture, explicit OpenRouter settings, and
`VECTOR_CLINE_DIAGNOSTICS=verbose`. The audit passed H1–H3, B1, V1, T1, all required P8-19
C2/C3/C4/C5 durable checks, and printed bounded visible `questionId`, question text, rationale,
choices, `main.py`, and `print("Hello World")` tool data. A post-run exact configured-API-key
search returned `api-key-leak=false`; cleanup reported `container-absent=true data-absent=true`.