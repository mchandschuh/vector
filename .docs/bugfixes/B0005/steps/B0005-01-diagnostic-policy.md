# B0005-01 — Define bounded diagnostic visibility policy

## Contract

Introduce an explicit policy resolver in the JavaScript Cline SDK wrapper:

- absent/unknown `VECTOR_CLINE_DIAGNOSTICS` → safe mode, 250-character preview;
- `verbose` → local diagnostic mode, 8 KiB preview, bounded tool/question/source/test values;
- every mode recursively redacts credentials and authentication material.

## Evidence

- focused wrapper tests prove default redaction, verbose field visibility, bounds, and
  unconditional secret/auth redaction;
- syntax and whitespace checks pass.

## Status

Proven. `node automation/test/cline_sdk_client_test.js` passed default/unknown safe-mode,
explicit verbose-mode, 250/8192-byte bounds, key-named secret, and embedded credential-like
value assertions. `node --check` and `git diff --check` passed.