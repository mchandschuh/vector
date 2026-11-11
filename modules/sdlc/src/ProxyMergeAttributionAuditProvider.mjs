/**
 * SDLC proxy/alias merge attribution audit provider (P4-11).
 *
 * Read-only current-payload rule. Reports every `repository-alias`
 * record whose `payload.reconciliationStatus === 'confirmed-duplicate'`
 * but whose `metadata.audit.mergedInto` is missing any of the four
 * P4-D6 attribution fields: `actor`, `beforeIdentity`, `afterIdentity`,
 * `mergedAt`. An un-attributed merge is exactly the silent operation
 * P4-D6 forbids.
 *
 * Per P4-D6, the only path that may advance `reconciliationStatus`
 * away from `unreviewed` is the explicit `sdlc alias merge` command
 * (P4-10), which always writes the four attribution fields. A
 * `confirmed-duplicate` alias missing any of them therefore indicates
 * either a silent merge or a hand-crafted record — either way, the
 * audit provider reports it as a finding.
 *
 * The rule ID `sdlc.proxy.merge-attribution` is the stable Phase 04
 * audit-matrix row in `.docs/workflows/sdlc/phases/04/audit-matrix.md`;
 * it is mapped to the executable owner `audit.sdlc-phase-four` in
 * `scripts/test/audit-manifest.json`.
 */

const RULE_ID = 'sdlc.proxy.merge-attribution';

const REQUIRED_ATTRIBUTION_FIELDS = Object.freeze([
  'actor',
  'beforeIdentity',
  'afterIdentity',
  'mergedAt',
]);

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function aliasRef(record) {
  return `${record.namespace ?? ''}:${record.logicalId ?? ''}@${record.version ?? 'current'}`;
}

function missingAttributionFields(mergedInto) {
  if (!isPlainObject(mergedInto)) return REQUIRED_ATTRIBUTION_FIELDS.slice();
  const missing = [];
  for (const field of REQUIRED_ATTRIBUTION_FIELDS) {
    const value = mergedInto[field];
    if (value === undefined || value === null || value === '') missing.push(field);
  }
  return missing;
}

function finding(record, missing) {
  const exactRef = aliasRef(record);
  return Object.freeze({
    ruleId: RULE_ID,
    owner: 'module:sdlc',
    severity: 'error',
    code: 'PROXY_MERGE_NOT_ATTRIBUTED',
    reasonCode: 'PROXY_MERGE_NOT_ATTRIBUTED',
    message: `Repository alias ${exactRef} has reconciliationStatus 'confirmed-duplicate' but metadata.audit.mergedInto is missing attribution field(s): ${missing.join(', ')}.`,
    affectedRefs: Object.freeze([exactRef]),
    exactRefs: Object.freeze([exactRef]),
    queryBasis: 'current repository-alias payload provider + payload.reconciliationStatus + metadata.audit.mergedInto attribution-fields presence check',
    proof: Object.freeze({ kind: 'current-payload-query', queryBasis: 'current payload reconciliationStatus === "confirmed-duplicate" AND metadata.audit.mergedInto field-presence scan' }),
    recovery: `Re-merge via \`sdlc alias merge --alias ${record.namespace ?? '<ns>'}:${record.logicalId ?? '<logicalId>'} --into <ns>:<logicalId> --actor <id> --reason <text>\` so metadata.audit.mergedInto carries all of: actor, beforeIdentity, afterIdentity, mergedAt.`,
    details: Object.freeze({
      reconciliationStatus: 'confirmed-duplicate',
      missingFields: Object.freeze(missing.slice()),
      queryBasis: 'current payload reconciliationStatus + metadata.audit.mergedInto field-presence',
    }),
  });
}

/**
 * @typedef {{ id: string; audit: (input: { records: readonly unknown[] }) => readonly unknown[] }} AuditProvider
 */

/**
 * Module-owned audit provider. Sources the SDLC records directly via the
 * `records` argument supplied by the generic core audit orchestrator.
 *
 * @type {AuditProvider}
 */
export const proxyMergeAttributionAuditProvider = Object.freeze({
  id: 'sdlc.proxy-merge-attribution-audit',
  audit: ({ records }) => {
    if (!Array.isArray(records)) return Object.freeze([]);
    const findings = [];
    for (const record of records) {
      if (!record || typeof record !== 'object') continue;
      if (record.logicalType !== 'repository-alias') continue;
      const payload = (record.payload && typeof record.payload === 'object') ? record.payload : {};
      if (payload.reconciliationStatus !== 'confirmed-duplicate') continue;
      const metadata = (record.metadata && typeof record.metadata === 'object') ? record.metadata : {};
      const audit = (metadata.audit && typeof metadata.audit === 'object') ? metadata.audit : null;
      const mergedInto = audit ? audit.mergedInto : undefined;
      const missing = missingAttributionFields(mergedInto);
      if (missing.length > 0) findings.push(finding(record, missing));
    }
    return Object.freeze(findings);
  },
});

export const _internal = Object.freeze({ RULE_ID, REQUIRED_ATTRIBUTION_FIELDS });
