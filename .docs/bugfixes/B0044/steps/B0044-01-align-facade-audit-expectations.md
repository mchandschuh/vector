# B0044-01 — Align facade audit expectations

## Contract

P9-40/P9-41/P9-42 must prove B0027’s selected facade contract: one generic help tool plus
the two selected role tools; unavailable non-selected operations return bounded structured
facade failures and do not invoke the host.

## Required validation

```bash
node --check scripts/test/phase9_p9_40_full_p8_trust_path_session_composition_test.js
node --check scripts/test/phase9_p9_41_fake_provider_requirement_proposal_through_full_workflow_boundary_test.js
node --check scripts/test/phase9_p9_42_requirement_agent_authority_negative_controls_test.js
git diff --check
```

Run all three owners on a fresh PostgreSQL fixture with teardown/absence.