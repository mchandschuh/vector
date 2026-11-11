import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SchemaValidator } from '../../../../src/core/schemas/SchemaValidator.js';
import { readModuleCatalog, resolveCatalogArtifact } from '../../../../src/core/schemas/ModuleCatalog.js';

const moduleRoot = join(process.cwd(), 'modules', 'sdlc');
const timestamp = '2026-09-22T00:00:00Z';
const exactRef = { namespace: 'team', logicalId: 'feature.product', recordId: 'record.product.1', version: 1 };
const actorRef = { kind: 'service', id: 'sdlc.default-policy' };
const validPayload = {
  kind: 'assumption', state: 'active', materiality: 'non-blocking', statement: 'Use the local reading-list default.',
  product: exactRef, owner: actorRef, sourceRefs: [exactRef], affectedRefs: [exactRef], affectedGates: ['requirements-ready'],
  assumption: {
    origin: 'policy-default', defaultId: 'reading-list.local', appliedValue: { format: 'markdown' }, appliedValueDigest: `sha256:${'a'.repeat(64)}`,
    policy: { id: 'local-reading-list', version: '1.0.0', digest: `sha256:${'b'.repeat(64)}` },
    applicability: { evaluatorId: 'sdlc.low-risk-defaults', evaluatorVersion: '1.0.0', result: 'eligible-low-risk', inputRefs: [exactRef], inputDigest: `sha256:${'c'.repeat(64)}` },
    appliedBy: actorRef,
  },
  review: { triggers: ['expires-at'], expiresAt: '2026-12-31T00:00:00Z' },
  extensions: { 'sdlc.planning-issue-assumption-lifecycle': { sourceIdempotencyKey: 'assumption-1', requestDigest: `sha256:${'d'.repeat(64)}` } },
};
const document = (payload: Record<string, unknown>) => ({ title: 'Planning assumption', payload, metadata: { timestamp } });
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

describe('SDLC B0010 planning-issue assumption definition', () => {
  it('registers and validates the closed assumption-only v1 contract', async () => {
    const catalog = await readModuleCatalog(join(moduleRoot, 'module-catalog.json'));
    const entry = catalog.definitions.find((candidate) => candidate.logicalType === 'planning-issue');
    expect(entry).toMatchObject({ kind: 'record', installStatus: 'phase-2-enabled', logicalType: 'planning-issue' });
    const artifact = JSON.parse(await readFile(resolveCatalogArtifact(join(moduleRoot, 'module-catalog.json'), entry!), 'utf8')) as { logicalId: string; payload: { targetLogicalType: string; jsonSchema: Record<string, unknown> } };
    expect(artifact).toMatchObject({ logicalId: 'schema_sdlc_planning_issue', payload: { targetLogicalType: 'planning-issue' } });
    const commonTypes = JSON.parse(await readFile(join(process.cwd(), 'modules/core/schemas/common-types/core-common-types.schema.json'), 'utf8')) as Record<string, unknown>;
    const validator = new SchemaValidator({ trustedSchemas: [commonTypes] });
    validator.assertCompilable(artifact.payload.jsonSchema);
    expect(validator.validate(artifact.payload.jsonSchema, document(validPayload)).valid).toBe(true);
  });

  it('rejects unsupported kinds, unknown fields, incomplete refs, invalid digests, and invalid review triggers', async () => {
    const catalog = await readModuleCatalog(join(moduleRoot, 'module-catalog.json'));
    const entry = catalog.definitions.find((candidate) => candidate.logicalType === 'planning-issue')!;
    const artifact = JSON.parse(await readFile(resolveCatalogArtifact(join(moduleRoot, 'module-catalog.json'), entry), 'utf8')) as { payload: { jsonSchema: Record<string, unknown> } };
    const commonTypes = JSON.parse(await readFile(join(process.cwd(), 'modules/core/schemas/common-types/core-common-types.schema.json'), 'utf8')) as Record<string, unknown>;
    const validator = new SchemaValidator({ trustedSchemas: [commonTypes] });
    const cases = [
      (() => { const value = clone(validPayload); value.kind = 'ambiguity'; return value; })(),
      (() => { const value = clone(validPayload) as typeof validPayload & { unexpected?: boolean }; value.unexpected = true; return value; })(),
      (() => { const value = clone(validPayload); delete (value.product as { version?: number }).version; return value; })(),
      (() => { const value = clone(validPayload); value.assumption.appliedValueDigest = 'sha256:bad'; return value; })(),
      (() => { const value = clone(validPayload); value.review = { triggers: ['expires-at'] }; return value; })(),
      (() => { const value = clone(validPayload); value.review = { triggers: ['explicit-review'], expiresAt: '2026-12-31T00:00:00Z' }; return value; })(),
    ];
    for (const value of cases) expect(validator.validate(artifact.payload.jsonSchema, document(value)).valid).toBe(false);
  });
});