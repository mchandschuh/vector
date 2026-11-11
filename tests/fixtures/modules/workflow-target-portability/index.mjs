import { createHash } from 'node:crypto';

export const SYNTHETIC_WORKFLOW_TARGET_PROVIDER_ID = 'synthetic.workflow-target';

/**
 * Checked-in non-SDLC domain-module fixture used only by the P6-03 portability audit.
 * It contributes generic target semantics and receives neither storage nor a transaction.
 */
export const syntheticWorkflowTargetProvider = Object.freeze({
  providerId: SYNTHETIC_WORKFLOW_TARGET_PROVIDER_ID,
  version: '1.0.0',
  async resolveTarget(record) {
    const payload = record?.payload;
    if (!isExactRef(record?.ref) || record.logicalType !== 'synthetic-work-item' || !isExactRef(payload?.repository) || typeof payload.branch !== 'string' || !payload.branch) return null;
    return Object.freeze({
      providerId: SYNTHETIC_WORKFLOW_TARGET_PROVIDER_ID,
      providerVersion: '1.0.0',
      target: Object.freeze({ ...record.ref }),
      versionDigest: `sha256:${createHash('sha256').update(JSON.stringify({ ref: record.ref, payload })).digest('hex')}`,
      repositoryScope: Object.freeze({ repository: Object.freeze({ ...payload.repository }), branch: payload.branch }),
    });
  },
});

/** Minimal valid module contribution: no schemas, commands, DDL, repository, or transaction ports. */
export const vdbDomainModule = Object.freeze({
  apiVersion: 1,
  id: 'workflow-target-portability-fixture',
  version: '1.0.0',
  describe: 'Checked-in P6-03 synthetic non-SDLC Workflow target portability fixture.',
  commands: [],
  schemas: [],
  relationshipDefinitions: [],
  workflowTargetProviders: [syntheticWorkflowTargetProvider],
});

function isExactRef(value) {
  return value !== null && typeof value === 'object'
    && typeof value.namespace === 'string' && value.namespace.length > 0
    && typeof value.logicalId === 'string' && value.logicalId.length > 0
    && typeof value.recordId === 'string' && value.recordId.length > 0
    && Number.isInteger(value.version) && value.version > 0;
}