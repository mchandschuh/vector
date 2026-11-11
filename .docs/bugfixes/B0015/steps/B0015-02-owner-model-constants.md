# B0015-02 — Move live owners to checked-in model constants

## Scope

Make the three live audit scripts own their model selection as simple checked-in
non-secret constants. Use the shared explicit-live provider/key resolver for live
execution and receipts.

## Required behavior

- P8 JavaScript declares its live model locally.
- P8 Python declares its live model locally and passes the same shared credential
  contract to its child composition.
- P9 requirement-author declares its live model locally and uses the shared resolver.
- Each live owner requires explicit live opt-in, shared provider/key configuration, and
  current-run evidence context before any provider session or receipt.
- Persisted profile model values and all model environment aliases are ignored for the
  live model.
- Owner-specific provider/model/key variables are not reintroduced as compatibility
  aliases.

## Affected artifacts

- `scripts/test/phase8_real_agent_javascript_test.js`;
- `scripts/test/phase8_real_agent_python_test.js`;
- `scripts/test/phase9_requirement_author_live_test.js`;
- focused owner/preflight tests and receipt assertions.

## Validation

```bash
node --check scripts/test/phase8_real_agent_javascript_test.js
node --check scripts/test/phase8_real_agent_python_test.js
node --check scripts/test/phase9_requirement_author_live_test.js
npm run audit:phase8-real-agent-javascript -- --strict
npm run audit:phase8-real-agent-python -- --strict
npm run audit:phase9-requirement-author-live -- --strict
git diff --check
```

Evidence tier: focused owner/static/preflight audit. These checks prove the owner
contract and fail-closed behavior; without authorized configuration they do not prove a
live provider session.

## Planned commit

`B0015-02: Hardcode live audit owner models`

## Dependencies

B0015-01; B0014's current-run receipt and explicit-live boundaries.

## Implementation status

Implemented in `002f7ff`. All three owner scripts passed syntax checks, both P8 preflight
helpers passed, and the P9 missing-configuration run remained fail-closed without provider
contact. No live session or receipt was claimed.