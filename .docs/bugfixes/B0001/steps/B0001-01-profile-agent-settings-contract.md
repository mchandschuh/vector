# B0001-01 — Define the agent-settings profile contract

## Objective

Replace the generic Workflow profile's placeholder model configuration with a required,
extensible `agentSettings` object for autonomous roles.

This is a breaking contract change. The implementation must not read, translate, default,
or preserve the old `modelConstraints.provider` / `modelConstraints.model` shape.

## Scope

Primary files:

- `/home/michael/src/personal/vector/src/core/workflow/contracts.ts`
- `/home/michael/src/personal/vector/src/core/workflow/WorkflowProfileService.ts`
- `/home/michael/src/personal/vector/src/core/workflow/errors.ts`
- `/home/michael/src/personal/vector/tests/unit/workflow/WorkflowProfileService.test.ts`

Define the generic types:

```ts
interface WorkflowProfileAgentSettings {
  readonly systemPrompt: string;
  readonly modelChain: readonly WorkflowProfileModelSelection[];
}

interface WorkflowProfileModelSelection {
  readonly provider: string;
  readonly model: string;
}
```

Add `agentSettings` to both declaration and request contracts. Remove `modelConstraints`
from the active declaration contract rather than retaining an alias.

## Required behavior

`WorkflowProfileService` must validate and normalize:

1. `agentSettings` is a JSON object.
2. `systemPrompt` is a non-empty string after trimming.
3. `systemPrompt` has an explicit bounded maximum size suitable for an SDK system
   prompt. The limit must be a named constant and covered by tests.
4. `systemPrompt` is literal profile data. Reject supported variable/template forms,
   including `${...}` and `{{...}}`; do not interpolate or render it.
5. `modelChain` is a non-empty array.
6. Every model-chain entry is an object containing non-empty `provider` and `model`
   strings.
7. Model-chain entries are preserved in declared order. Do not select, rotate, retry,
   or escalate models in this step.
8. Provider IDs are normalized opaque non-empty identifiers. The initial accepted
   provider convention must include `openrouter` without introducing a provider-specific
   allowlist in core.
9. Model IDs accept OpenRouter-style qualified names such as `vendor/model-name`.
   Validate the shape needed to prevent whitespace/empty values, but do not hardcode a
   vendor or model catalog.
10. Recursive secret-like fields remain prohibited in all future-facing agent settings
    fields. In particular, no API key, credential, authorization header, or secret may
    be placed in a profile.

The canonical descriptor digest must include the complete normalized `agentSettings`
object. Changing the literal prompt, provider, model, or chain order must change the
descriptor digest. Source authority, idempotency, lifecycle, and supersession metadata
remain excluded from the descriptor digest as they are today.

The full object must remain available on the returned immutable declaration. Do not
decompose it into separate profile fields at this boundary.

## Tests

Extend the existing generic profile unit tests to prove:

- valid single-entry OpenRouter settings are accepted;
- prompt whitespace is normalized only at the contract boundary and the stored prompt
  remains the intended literal text;
- `${variable}` and `{{variable}}` prompts are rejected;
- empty and over-limit prompts are rejected;
- empty model chains and incomplete entries are rejected;
- model-chain order is preserved;
- old `modelConstraints`-only requests are rejected;
- secrets nested in future agent-settings fields are rejected;
- digest changes when prompt, provider, model, or order changes;
- equivalent object-key order produces the same digest.

Use the existing `WorkflowProfileContractError` reason-code pattern. Add specific reason
codes where they improve auditability rather than relying on native TypeErrors.

## Validation

Run:

```bash
npm test -- tests/unit/workflow/WorkflowProfileService.test.ts
npm run typecheck
npm run lint
git diff --check
```

## Completion evidence

This step is complete only when the focused unit test, typecheck, lint, and whitespace
checks pass after the final change. Record the exact results in the B0001 task dossier.

## Non-goals

- No Cline SDK changes.
- No provider credential lookup.
- No model-chain escalation or fallback.
- No SDLC role-specific branches in `src/core/`.
- No backward-compatibility adapter for `modelConstraints`.

## Intended commit

`B0001: Define workflow agent settings contract`
