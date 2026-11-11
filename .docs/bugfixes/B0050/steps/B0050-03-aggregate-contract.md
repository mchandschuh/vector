# B0050-03 — Add aggregate result/error contract

## Status

Proven in commit `15497f5`. Node syntax, closed-schema compilation/examples, normalizers,
authority-field rejection, dry-run invariant, exact references, and JSON Pointer tests pass
4/4 with typecheck.

## Objective

Define a reusable SDLC module contract for aggregate command results and errors. The
contract must expose stable statuses, plan metadata, exact refs, JSON Pointer issue paths,
retryability, and controlled next actions without granting authority.

## Implementation boundary

- add a module-owned contract/helper under `modules/sdlc/src/`;
- keep generic CLI error mapping unchanged unless a proven generic gap exists;
- use closed Draft 2020-12 schemas for agent-facing DTOs;
- test normalization and rejection of unsupported fields.

## Required regressions

- valid planned, created, unchanged, conflict, invalid, and blocked result forms;
- stable issue path/code/retryable/nextAction fields;
- unknown-field rejection;
- bounded safe messages and exact-ref shape validation;
- no approval, execution, or evidence authority fields admitted.

## Planned commit

`B0050-C3: Define SDLC aggregate result and error contracts`
