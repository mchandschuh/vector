# B0007-10 — Repair the JavaScript real-agent audit loader boundary

## Contract

Make `audit.phase8-real-agent-javascript` executable through the aggregate strict
runner. The audit must load the repository's TypeScript-backed runtime imports with
the same supported loader convention used by the other TypeScript operational audits,
without changing the real-agent, provider, credential, or promotion policy.

The repair must preserve the audit's fail-closed behavior, fixture teardown, and
provider-free default mode. It must not replace the real audit with the preflight
helper, add a compiled artifact solely to hide the loader mismatch, or manufacture
live evidence.

## Confirmed failure

The latest `/home/michael/src/personal/vector/audit.log` failed
`audit.phase8-real-agent-javascript` at lines 27688–27708 before the audit reported a
step result:

```text
Error [ERR_MODULE_NOT_FOUND]: Cannot find module
'/home/michael/src/personal/vector/src/core/storage/postgres/PostgresStorageProvider.js'
imported from /home/michael/src/personal/vector/src/core/cli/ContextFactory.ts
```

The source file exists as
`/home/michael/src/personal/vector/src/core/storage/postgres/PostgresStorageProvider.ts`,
not as a `.js` file. The audit imports `ContextFactory.ts` and other TypeScript
resources, but its manifest entry does not specify `"nodeArgs":["--import","tsx"]`.
The adjacent JavaScript preflight entry does specify that loader and passed separately;
that does not prove the operational audit.

## Affected resources

- `/home/michael/src/personal/vector/scripts/test/audit-manifest.json`,
  `audit.phase8-real-agent-javascript` entry;
- `/home/michael/src/personal/vector/scripts/test/phase8_real_agent_javascript_test.js`;
- `/home/michael/src/personal/vector/src/core/cli/ContextFactory.ts` and its
  TypeScript PostgreSQL provider imports;
- `/home/michael/src/personal/vector/audit.log`, latest failure evidence;
- B0007-08 aggregate classification and B0007-09 review follow-up.

## Evidence and validation

- Run `node scripts/test_all.js --check` and confirm manifest validity.
- Run the operational audit directly with the repository loader:
  `node --import tsx scripts/test/phase8_real_agent_javascript_test.js --strict`.
- Run the same audit through `npm run audit:log-all` in a fresh disposable fixture.
- Confirm the audit reaches its declared steps, reports bounded provider-free behavior,
  and performs its Git/PostgreSQL/generated-state teardown.
- Confirm the adjacent preflight audit remains passing.
- Confirm no live-provider environment variables or secrets are introduced implicitly.
- Run `git diff --check` and inspect the manifest/script diff for scope.

## Dependencies and non-goals

B0007-01 provides the aggregate runner and B0007-08 provides the latest failure
classification. B0007-07/B0007-11 live-evidence policy remains separate from this
loader repair.

Do not make the JavaScript audit pass by skipping its operational body, switching it
to the preflight script, weakening strict exit handling, or treating a provider-free
run as Phase 08 evidence.

## Proposed commit

`B0007-10: Repair JavaScript real-agent audit loader`

## Status

Implemented and proven. Commit `c49b5a2` adds the repository-standard
`nodeArgs: ["--import", "tsx"]` loader to the JavaScript operational manifest entry.
The manifest check passed, and the direct strict provider-free audit reached H1/H2/B1/T1
and C6 authority-negative checks without the prior `ERR_MODULE_NOT_FOUND`. Its strict
non-zero result remains expected because durable/live composition requires explicit opt-in.