# Phase 03 Canonical Examples

The examples are target-state contracts, not claims that the CLI currently supports
these inputs or receipts. All IDs/timestamps are illustrative and each result would be
wrapped by the standard Vector success envelope.

## 1. Generic `revalidate` transition preview

Request:

```json
{
  "logicalId": "requirement_retry_window",
  "namespace": "payments",
  "ifVersion": 1,
  "validFrom": "2026-08-04T16:00:00Z",
  "actor": {
    "kind": "human",
    "id": "user_michael"
  },
  "changeReason": "Expanded acceptance scope",
  "dryRun": true
}
```

Result excerpt:

```json
{
  "action": "update",
  "result": {
    "transition": {
      "base": {
        "namespace": "payments",
        "logicalId": "requirement_retry_window",
        "recordId": "rec_req_v1",
        "version": 1
      },
      "successor": {
        "namespace": "payments",
        "logicalId": "requirement_retry_window",
        "recordId": "would-create",
        "version": 2
      },
      "changedFields": [
        "/payload/acceptanceCriteria"
      ],
      "decisions": [
        {
          "kind": "continue-pending",
          "segmentId": "seg_validates_tc_retry_req_v1",
          "reasonCode": "CARRY_REVALIDATE_DEPENDENCY_CHANGED",
          "definition": {
            "logicalId": "sdlc-validates",
            "recordId": "rec_def_sdlc_validates_v3",
            "version": 3,
            "moduleId": "sdlc",
            "policyDigest": "sha256:4cf9..."
          }
        },
        {
          "kind": "preserve-old-only",
          "segmentId": "seg_supports_run91_req_v1",
          "reasonCode": "CARRY_NEVER_EXACT_SCOPE",
          "definition": {
            "logicalId": "sdlc-supports",
            "recordId": "rec_def_sdlc_supports_v2",
            "version": 2,
            "moduleId": "sdlc",
            "policyDigest": "sha256:1d55..."
          }
        }
      ],
      "projectionWork": [],
      "sourceWatermark": {
        "namespace": "payments",
        "sourceSequence": "82",
        "eventId": "evt_temporal_82"
      }
    },
    "persisted": false
  },
  "success": true
}
```

The SDLC definition declares policy/selector data. Core creates both decisions; the
module did not execute `revalidate` or `never` logic. A persisted successor stores the
same exact definition record and policy digest. A later definition install may govern a
new transition, but cannot change this preview's decision after it is committed.

## 2. Retrospective correction and recorded-time query

An assertion was recorded on 2026-08-02 as applying from 2026-08-01. On 2026-08-04 an
authorized correction says it actually became applicable on 2026-08-03.

```json
{
  "action": "temporal-relationship-correct",
  "result": {
    "correctedSegmentId": "seg_approval_v1",
    "priorRevisionId": "rev_approval_v1_1",
    "correctingRevisionId": "rev_approval_v1_2",
    "transactionTime": {
      "prior": {
        "from": "2026-08-02T09:00:00Z",
        "to": "2026-08-04T15:00:00Z"
      },
      "next": {
        "from": "2026-08-04T15:00:00Z"
      }
    },
    "validTime": {
      "from": "2026-08-03T00:00:00Z"
    },
    "correctedFromRevisionId": "rev_approval_v1_1",
    "projectionWatermark": {
      "namespace": "payments",
      "sourceSequence": "82",
      "eventId": "evt_temporal_82"
    }
  },
  "success": true
}
```

Querying `--valid-at 2026-08-02T12:00:00Z --recorded-at 2026-08-03T12:00:00Z` returns
the original then-known claim. The same valid cut with
`--recorded-at 2026-08-04T16:00:00Z` returns the corrected history. Neither query
rewrites or hides the prior recorded belief.

## 3. Historical relationship query receipt

```json
{
  "action": "relationships",
  "result": {
    "logicalId": "requirement_retry_window",
    "relationships": [
      {
        "segmentId": "seg_implements_artifact_v2_req_v2",
        "representation": "direct",
        "predicate": "implements",
        "source": {
          "logicalId": "code_artifact_retry",
          "recordId": "rec_artifact_v2",
          "version": 2
        },
        "target": {
          "logicalId": "requirement_retry_window",
          "recordId": "rec_req_v2",
          "version": 2
        },
        "state": "pending-revalidation",
        "supportStatus": "inherited-unverified",
        "inheritedFromSegmentId": "seg_implements_artifact_v1_req_v1",
        "effectiveRevisionId": "rev_implements_artifact_v2_req_v2_1"
      }
    ],
    "temporal": {
      "validAt": "2026-08-04T16:00:00Z",
      "recordedAt": "2026-08-04T16:05:00Z",
      "consistency": "canonical",
      "sourceWatermark": {
        "namespace": "payments",
        "sourceSequence": "83",
        "eventId": "evt_temporal_83"
      }
    }
  },
  "success": true
}
```

`pending-revalidation` is visible as traceability context only. It cannot become
passing evidence without Phase 02 applicability rules accepting a separately exact
observation.

## 4. Projection verification result

```json
{
  "action": "temporal-projection-verify",
  "result": {
    "namespace": "payments",
    "requestedWatermark": {
      "namespace": "payments",
      "sourceSequence": "83",
      "eventId": "evt_temporal_83"
    },
    "canonicalWatermark": {
      "namespace": "payments",
      "sourceSequence": "83",
      "eventId": "evt_temporal_83"
    },
    "projectionWatermark": {
      "namespace": "payments",
      "sourceSequence": "81",
      "eventId": "evt_temporal_81"
    },
    "consistent": false,
    "missingSegmentIds": [
      "seg_implements_artifact_v2_req_v2"
    ],
    "unexpectedSegmentIds": [],
    "recovery": "Run vector temporal projection rebuild --namespace payments --through-watermark 83 or query with --consistency canonical."
  },
  "success": true
}
```

A projection mismatch is not repaired by inserting/deleting a projection row manually.
The generic rebuild recomputes it from canonical segments.

## 5. Unknown-valid legacy context remains separate

An imported Phase 1 relationship has a trusted ingestion time but no supported
engineering effective time. A canonical query may opt in to visibility of this gap:

```json
{
  "action": "relationships",
  "result": {
    "relationships": [],
    "indeterminateRelationships": [
      {
        "segmentId": "seg_legacy_design_7",
        "effectiveRevisionId": "rev_legacy_design_7_1",
        "validTime": {
          "kind": "unknown",
          "reason": "legacy-no-valid-time",
          "provenance": "migration:024/backfill"
        }
      }
    ],
    "temporal": {
      "validAt": "2026-08-04T16:00:00Z",
      "recordedAt": "2026-08-04T16:05:00Z",
      "consistency": "canonical",
      "sourceWatermark": {
        "namespace": "payments",
        "sourceSequence": "83",
        "eventId": "evt_temporal_83"
      }
    }
  },
  "success": true
}
```

The legacy segment is not evidence that the relationship applied at the requested cut.
It stays outside `relationships` and cannot make a projection or applicability result
appear complete.

## 6. Definition change preserves historical policy

The `sdlc-validates` definition changes from version 3 to version 4 after the pending
successor in example 1 was recorded. A historical read still identifies version 3 and
its captured policy digest rather than resolving version 4:

```json
{
  "action": "relationships",
  "result": {
    "relationships": [
      {
        "segmentId": "seg_implements_artifact_v2_req_v2",
        "effectiveRevisionId": "rev_implements_artifact_v2_req_v2_1",
        "policy": {
          "definitionLogicalId": "sdlc-validates",
          "definitionRecordId": "rec_def_sdlc_validates_v3",
          "definitionVersion": 3,
          "policyDigest": "sha256:4cf9...",
          "currentOwnerAvailability": "available-but-superseded"
        }
      }
    ],
    "temporal": {
      "validAt": "2026-08-04T16:00:00Z",
      "recordedAt": "2026-08-05T12:00:00Z",
      "consistency": "canonical",
      "sourceWatermark": {
        "namespace": "payments",
        "sourceSequence": "84"
      }
    }
  },
  "success": true
}
```

`currentOwnerAvailability` is diagnostic only. If the recorded policy bytes/digest are
missing or malformed, the response reports `TEMPORAL_POLICY_PROVENANCE_INVALID`; it does
not substitute the active version 4 policy.

## 7. An unconverted route fails before writing

Before its adapter joins the lifecycle unit of work, an internal/import route cannot
silently create an unexamined successor:

```json
{
  "action": "temporal route unavailable",
  "error": {
    "code": "TEMPORAL_ROUTE_UNAVAILABLE",
    "message": "This write route is not temporal-enabled; no successor was written.",
    "recovery": "Use the lifecycle-enabled core façade or complete the route migration."
  },
  "success": false
}
```

The corresponding test reads the base logical record, incident segments, lifecycle
events, and projection watermark afterward to prove they are unchanged.