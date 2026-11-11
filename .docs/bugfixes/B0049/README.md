# B0049 — Bound the requirement-author live facade prompt
## STATUS: COMPLETED_EVIDENCE_DOCUMENTED

## Objective

Keep the requirement-author live owner inside the existing 32KB fail-closed facade bound
without dropping admitted schemas, tools, authority guidance, or host validation.

## Observed defect

After B0046 repaired target admission, live run `b0046-live-1790875335-93180` reached the
claimed manifest but stopped before provider startup with
`AGENT_FACADE_PROMPT_TOO_LARGE:32000`. Measurement showed the exact selected facade consumes
about 29.3KB before transient context; passing the full compiled context duplicates material
available through the admitted read tool and exceeds the bound.

## Scope

- Pass a compact target-bound task instruction to the live adapter.
- Require the model to invoke the admitted bounded-context read before proposing.
- Keep both selected schemas, proposal validation, manifest/profile/session provenance,
  authority negatives, receipt gate, and 32KB limit unchanged.

## Non-goals

- Do not raise the facade size bound or omit selected schemas.
- Do not place raw context, credentials, lease data, or transcripts in the compact prompt.

## Plan

| Commit | Outcome | Validation | Subject |
| --- | --- | --- | --- |
| C1 | Compact live task uses admitted read/propose flow under existing bound. | focused tests; prompt measurement; syntax/typecheck; live owner | `B0049-C1: Bound requirement author live facade prompt` |

## Status

Focused prompt/adapter regressions passed 7/7; syntax, typecheck, and diff checks passed. The
complete facade with the compact exact-ref task measured 31,710 bytes under the unchanged
32,000-byte bound. Fresh live owner `b0049-live-1790875721-107039` passed
H1/H2/H3/B1/B2/B3/B4/N1/N2/N3/N4/T1, recorded a current provider-backed receipt, and proved
container/data/artifact absence. The model used both admitted read and proposal tools.