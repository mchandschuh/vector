# B0043 — Preserve canonical operation IDs in Cline tool descriptions
## STATUS: IMPLEMENTATION_COMPLETED

## Objective

Repair the shared Cline adapter/tool-description contract exposed after B0040 migrated
P9-40–P9-42 to exact product fixtures. The manifest contains the correct canonical
operation IDs, but the model-facing `extraTools[].description` omits them, so the fake
session owners cannot locate their admitted read/proposal tools.

## Observed defect

Fresh B0040-C1 focused run `b0040-c1-focused-1790871539-4114860` produced:

- P8-02: PASS;
- P9-63: PASS;
- P9-40: `P9_40_READ_TOOL_ALIAS_MISSING`;
- P9-41: `P9_41_PROPOSAL_TOOL_ALIAS_MISSING`;
- P9-42: `P9_42_PROPOSAL_TOOL_ALIAS_MISSING`;
- teardown: `container_absent=true data_absent=true`.

`ClineAdapter.extraTools()` creates provider-safe aliases from canonical IDs, but its
description contains only the descriptor description/documentation summary. The owners’
fake SDKs locate the exact admitted tool by canonical operation ID in that description.

## Scope

- Include the canonical operation ID in every model-facing extra-tool description while
  preserving the provider-safe alias and host authorization closure.
- Add focused adapter regression coverage for canonical operation-ID discoverability,
  alias safety, and host dispatch preservation.
- Rerun P9-40–P9-42 on a fresh disposable PostgreSQL fixture.

## Explicit non-goals

- Do not expose raw storage/provider authority or broaden selected manifest tools.
- Do not change operation IDs, profile allowlists, request/result schemas, or session
  security boundaries.
- Do not claim live-provider evidence or P9-76/P9-80 promotion.
- Do not classify or repair semantic-search in this item.

## Numbered delivery plan

| Commit | Purpose | Affected files | Required evidence | Intended subject |
| --- | --- | --- | --- | --- |
| C1 | Preserve canonical operation IDs in model-facing tool descriptions and add regression coverage. | `ClineAdapter`; adapter unit test; B0043/current-task dossier | focused adapter tests; P9-40/P9-41/P9-42 fresh owners; typecheck; diff check | `B0043-C1: Preserve canonical Cline tool operation IDs` |
| C2 | Reclassify the aggregate after the adapter repair. | B0043/current-task evidence | fresh provider-free aggregate | `B0043-C2: Validate Cline tool alias repair` |

## Status

The shared alias defect was repaired in B0043-C1. Focused adapter tests/typecheck passed,
and the fresh B0044-C1 rerun proved P9-40/P9-41/P9-42 now discover canonical aliases and
complete their provider-free sessions; teardown/absence passed. Remaining aggregate
reclassification and live evidence are still pending.