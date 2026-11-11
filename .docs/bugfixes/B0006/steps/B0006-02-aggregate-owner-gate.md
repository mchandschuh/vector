# B0006-02 — Require aggregate owner proof and label model sources

## Contract

The Python P8-19 owner must require `PROVEN P8_C2_DURABLE_PREQUESTION_GRAPH` and
`PROVEN P8_C3_CLARIFICATION_WAIT`, not only selected leaf steps. Audit headers must label
bootstrap/default provider settings separately from the profile-selected model observed in the
actual Cline request.

## Evidence

- Python preflight regression checks aggregate proof requirements and model-source labels;
- strict provider-free behavior remains fail-closed.

## Status

Proven. Python preflight verifies the inner audit is invoked with `--strict` and requires both
aggregate C2/C3 proof lines. Final output also labels `bootstrap-defaults` and `persisted-profile`
configuration separately; the actual clarification trace used the persisted profile model.