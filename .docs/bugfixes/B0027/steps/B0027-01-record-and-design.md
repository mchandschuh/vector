# B0027-01 — Record the complete selected-facade prompt contract

## Objective

Create the durable bugfix and current-task evidence contract before source edits. Keep
the repair at the generic prompt/runner boundary and preserve manifest-scoped authority.

## Reproduction and finding

On the clean baseline, the focused Cline adapter tests and typecheck passed. Inspection
of `/home/michael/src/personal/vector/src/runner/ClineAdapter.ts` showed that
`run()` constructs:

```text
runtime.agentSettings.systemPrompt + transientPrompt
```

The selected request schema is passed to each SDK extra tool as `inputSchema`, but the
effective prompt does not contain the selected result schema, the complete request
schema text, or the generic facade-help/failure schema contract.

## Design decisions

- Use the selected `WorkflowAttemptManifest` as the only schema source at runtime.
- Serialize exact schema objects with recursively sorted object keys so equivalent
  schema objects produce the same prompt regardless of construction order.
- Render the generic help request/result/failure schemas from the existing canonical
  constants in `AgentToolFacade.ts`.
- Render one shared expected-failure schema section and explicitly bind it to every
  selected operation; do not duplicate a large schema per operation unnecessarily.
- Keep the existing SDK `inputSchema` and host-side validation paths intact.
- Bound the complete rendered prompt at 32,000 UTF-8 bytes, matching the existing
  prompt-budget convention, and fail before provider session creation.

## Acceptance and evidence

- Documentation review proves the selected-only scope and non-goals.
- The implementation plan names the exact source, test, and audit owners.
- No source behavior is claimed proven by this step alone.

## Planned commit

`B0027-C1: Record complete selected-facade prompt schema defect`

## Status

`proven` for intake/design documentation. Source implementation remains `planned`.
