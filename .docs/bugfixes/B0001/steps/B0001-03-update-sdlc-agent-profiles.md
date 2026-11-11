# B0001-03 — Update SDLC autonomous-agent profiles

## Objective

Migrate every checked-in SDLC autonomous role definition and profile fixture to the new
required `agentSettings` schema.

## Dependencies

- `/home/michael/src/personal/vector/.docs/bugfixes/B0001/steps/B0001-01-profile-agent-settings-contract.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0001/steps/B0001-02-profile-agent-settings-persistence.md`

## Scope

Primary files:

- `/home/michael/src/personal/vector/modules/sdlc/src/WorkflowProfileDefinitions.mjs`
- `/home/michael/src/personal/vector/modules/sdlc/index.mjs`, only if registration/version
  changes are required
- `/home/michael/src/personal/vector/modules/sdlc/tests/unit/`, in a new or existing
  profile-definition test
- all checked-in profile fixtures, declaration requests, audit fixtures, and test
  factories found by searching for `modelConstraints`, `provider: 'configured'`, and
  `model: 'policy-selected'`

## Profile content

Each current autonomous profile must define:

```js
agentSettings: {
  systemPrompt: 'literal role instructions',
  modelChain: [
    { provider: 'openrouter', model: 'vendor/model-name' },
  ],
}
```

Use a single model-chain entry for now. Do not implement selection beyond the first
declared entry and do not add escalation behavior.

The profiles to update include at least:

- `sdlc.clarification-author@1`;
- `sdlc.hello-world-implementor@1`;
- `sdlc.independent-reviewer@1`.

Choose explicit initial model IDs according to the repository's agreed OpenRouter naming
convention and document the choice in the step evidence. Do not use `configured`,
`policy-selected`, environment lookup, or global Cline settings as profile values.

## Prompt requirements

Prompts must be literal, bounded, role-specific, and free of variables. They must
restate stable role policy only; they must not duplicate transient task context that is
already compiled by `WorkflowContextService`.

At minimum:

- clarification author: ask exactly one bounded question, use only admitted tools, do
  not answer for a human, and do not claim persistence or approval authority;
- implementor: operate only within the isolated workspace and admitted tool surface, do
  not claim host evidence, and stop at the declared output boundary;
- reviewer: inspect only the supplied review context and produce the declared
  recommendation, without accepting, mutating, or promoting work.

Do not include credentials, raw task records, unbounded repository content, or variable
placeholders in these prompts.

## Versioning and configuration update

Because profile declarations are immutable and the schema is breaking:

- update declaration versions or explicit supersession metadata as required by the
  profile service;
- update source idempotency keys for materially changed declarations;
- update durable seed/configuration code and audit fixtures to declare the new shape;
- do not make old rows appear compatible through a translation layer.

The final checked-in module must contain no old `modelConstraints` agent configuration.

## Tests

Add module-local tests that assert:

- every exported SDLC profile has agent settings;
- every prompt is non-empty and contains no supported variable syntax;
- every model-chain entry has `provider` and `model`;
- every profile uses the intended initial `openrouter` entry;
- no profile contains secret-like settings;
- existing capability, tool, authority, runner, posture, and output-contract data is
  unchanged unless the migration requires a declared version update.

Add a repository-wide/static check if needed so future SDLC definitions cannot silently
reintroduce the old placeholder shape.

## Validation

```bash
npm run test:modules
npm run audit:sdlc-module -- --strict
npm run typecheck
npm run lint
git diff --check
```

## Completion evidence

The step is complete only when the module tests prove all existing autonomous profiles
use the new schema and the SDLC strict audit accepts the updated declarations.

## Non-goals

- No Cline invocation.
- No model-chain escalation or fallback.
- No generic-core branch on an SDLC role ID.
- No profile-level logging/token-limit fields yet; preserve `agentSettings` as the
  extension point for those later additions.

## Intended commit

`B0001: Migrate SDLC profiles to agent settings`
