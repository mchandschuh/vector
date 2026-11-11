# Phase 04 Canonical Examples — Namespace-Qualified Resolution and Cross-Namespace Relationships

The examples reflect actually implemented (P4-06) CLI behavior, verified fresh against
the running CLI and captured in `scripts/test/command_introspection_test.js` steps
`H6`/`H7`/`B6`/`B7`/`N2`. All IDs/timestamps below are illustrative.

## 1. Resolve a qualified reference

Request:

```bash
vector resolve project-a decision-1 --json
```

Result:

```json
{
  "namespace": "project-a",
  "logicalId": "decision-1",
  "recordId": "rec_4by9N1oHV2aVWEGnfxWWWG",
  "version": 1,
  "logicalType": "decision"
}
```

## 2. Resolve rejects a malformed candidate before any record read

Request (empty namespace positional is rejected by `resolveCrossNamespaceEndpoint`
shape validation, matching P4-02's "core never infers a namespace from context"):

```bash
vector resolve "" decision-1 --json
```

Result:

```json
{
  "error": "CROSS_NAMESPACE_ENDPOINT_INVALID",
  "message": "A cross-namespace endpoint must be a qualified reference; a bare local ID is same-namespace shorthand only.",
  "details": { "candidate": { "namespace": "", "logicalId": "decision-1" } }
}
```

## 3. Resolve dry-run preview (no record read)

Request:

```bash
vector resolve project-a decision-1 --dry-run --json
```

Result:

```json
{
  "namespace": "project-a",
  "logicalId": "decision-1",
  "recordId": "would-be-resolved",
  "version": 0,
  "logicalType": "would-be-resolved"
}
```

## 4. Cross-namespace relationship create — dry-run plan

Request:

```bash
vector relationship cross-namespace create \
  --predicate dependsOn --category logical \
  --source-namespace service-a --source-id checkout \
  --target-namespace shared-lib --target-id auth-sdk \
  --dry-run --json
```

Result (Phase 01 plan envelope, no generated ID, no clock value, no writer call):

```json
{
  "dryRun": true,
  "plan": {
    "kind": "cross-namespace-relationship-assertion-create",
    "targetNamespace": "shared-lib",
    "reads": [
      { "kind": "record", "ref": "service-a:checkout" },
      { "kind": "record", "ref": "shared-lib:auth-sdk" }
    ],
    "validations": [
      { "ruleId": "core.cross-namespace.policy", "outcome": "pending" },
      { "ruleId": "core.cross-namespace.definition-permits", "outcome": "pending" }
    ],
    "writes": [
      { "kind": "assertion", "operation": "create", "identity": { "predicate": "dependsOn" } }
    ],
    "provenance": {},
    "warnings": []
  }
}
```

## 5. Cross-namespace relationship create — fail-closed rejection (current default)

Until a future module composes a permitting `CrossNamespaceAuthorizationPolicy`, the
default `DenyAllCrossNamespacePolicy` denies every namespace pair (P4-D2):

Request:

```bash
vector relationship cross-namespace create \
  --predicate dependsOn --category logical \
  --source-namespace service-a --source-id checkout \
  --target-namespace shared-lib --target-id auth-sdk \
  --json
```

Result:

```json
{
  "error": "CROSS_NAMESPACE_ASSERTION_REJECTED",
  "message": "No module explicitly permits this namespace pair; the default policy denies every pair (fail-closed).",
  "details": {
    "reasonCode": "CROSS_NAMESPACE_POLICY_DENIED",
    "predicate": "dependsOn",
    "source": { "namespace": "service-a", "logicalId": "checkout" },
    "target": { "namespace": "shared-lib", "logicalId": "auth-sdk" },
    "message": "No module explicitly permits this namespace pair; the default policy denies every pair (fail-closed)."
  }
}
```

## 6. Other rejection reason codes (same error, different `details.reasonCode`)

- `SAME_NAMESPACE_PAIR`: source and target resolved to the same namespace; use the
  same-namespace `relate` command instead.
- `DEFINITION_DENIES_CROSS_NAMESPACE`: the policy permitted the pair, but the
  governing relationship-type definition's declared `crossNamespace` field is not
  `'allow'`. Both gates must independently permit the pair (P4-D2/P4-D3); neither
  alone is sufficient.
