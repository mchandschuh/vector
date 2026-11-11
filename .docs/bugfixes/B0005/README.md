# B0005 — Explicit local Cline diagnostic visibility

## STATUS: COMPLETED_EVIDENCE_DOCUMENTED

## Objective

Make bounded Cline tool conversations useful during local development. An explicit verbose
diagnostic mode must expose bounded clarification, tool, source-content, test, and validation
values in local trace events while credentials and authentication material remain redacted in
every mode.

## Defect

The final P8-19 proof persisted an adequate safe transcript, but the operator could not inspect
the model-selected clarification `questionId`/text/rationale or the `main.py` tool content.
Three independent trace renderers treated every `question`, `rationale`, and `content` key as
sensitive, so bounded local debugging required reconstructing facts from database state rather
than the conversation/host trace.

## Boundaries

- Default diagnostics remain safe/redacted and capped at 250 characters.
- `VECTOR_CLINE_DIAGNOSTICS=verbose` is explicit local-development opt-in and exposes only
  bounded diagnostic previews (8 KiB maximum); it does not change model requests, tool schemas,
  authority, persistence, or provider payloads.
- API keys, bearer tokens, passwords, secrets, credentials, cookies, authorization headers,
  connection strings, and known key-like values remain redacted in all modes.
- Full raw prompts, compiled context, transcripts, and provider request bodies remain excluded.
- Tool descriptor `redactionPolicy` is an authority/contract property and is not weakened by this
  logging repair.

## Completed steps

1. [Define bounded diagnostic visibility policy](steps/B0005-01-diagnostic-policy.md)
2. [Align workflow and clarification trace renderers](steps/B0005-02-align-trace-renderers.md)
3. [Prove verbose local P8-19 diagnostics](steps/B0005-03-verbose-p819-proof.md)

## Status

Proven on 2026-09-19. Default/verbose wrapper, adapter, and clarification regressions passed;
the fresh P8-19 PostgreSQL/Git/OpenRouter audit passed its new verbose V1 gate, durable P8-19
gates, configured-API-key absence check, and container/data teardown. Evidence:
`/tmp/b0005-p819-verbose-live-1789838870.log`.