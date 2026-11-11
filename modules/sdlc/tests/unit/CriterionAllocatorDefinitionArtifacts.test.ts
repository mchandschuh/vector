import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SchemaValidator } from '../../../../src/core/schemas/SchemaValidator.js';
import { readModuleCatalog, resolveCatalogArtifact } from '../../../../src/core/schemas/ModuleCatalog.js';

const moduleRoot = join(process.cwd(), 'modules', 'sdlc');
const timestamp = '2026-09-22T00:00:00Z';

const validPayload = {
  kind: 'criterion-allocator-state',
  productScope: { namespace: 'team', logicalId: 'product-hello' },
  nextNumber: 3,
  allocationPolicyVersion: 'phase09-criterion-allocator@1.0.0',
  maxRetries: 3,
  allocations: [
    { criterionId: 'AC-1-first-criterion', sourceIdempotencyKey: 'criterion-1', requestDigest: `sha256:${'a'.repeat(64)}` },
    { criterionId: 'AC-2-second-criterion', sourceIdempotencyKey: 'criterion-2', requestDigest: `sha256:${'b'.repeat(64)}` },
  ],
};

const document = (payload: Record<string, unknown>) => ({ title: 'Criterion allocator', payload, metadata: { timestamp } });
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

describe('SDLC P9-13 criterion-allocator definition', () => {
  it('is cataloged and validates a closed durable allocator payload', async () => {
    const catalogFile = join(moduleRoot, 'module-catalog.json');
    const catalog = await readModuleCatalog(catalogFile);
    const entry = catalog.definitions.find((candidate) => candidate.logicalType === 'criterion-allocator');
    expect(entry).toMatchObject({ kind: 'record', installStatus: 'phase-2-enabled', logicalType: 'criterion-allocator' });
    const artifact = JSON.parse(await readFile(resolveCatalogArtifact(catalogFile, entry!), 'utf8')) as { logicalId: string; payload: { targetLogicalType: string; jsonSchema: Record<string, unknown> } };
    expect(artifact).toMatchObject({ logicalId: 'schema_sdlc_criterion_allocator', payload: { targetLogicalType: 'criterion-allocator' } });
    const commonTypes = JSON.parse(await readFile(join(process.cwd(), 'modules/core/schemas/common-types/core-common-types.schema.json'), 'utf8')) as Record<string, unknown>;
    const validator = new SchemaValidator({ trustedSchemas: [commonTypes] });
    validator.assertCompilable(artifact.payload.jsonSchema);
    expect(validator.validate(artifact.payload.jsonSchema, document(validPayload)).valid).toBe(true);
  });

  it('rejects unsupported policy, excessive retry budget, and authority-like fields', async () => {
    const catalogFile = join(moduleRoot, 'module-catalog.json');
    const catalog = await readModuleCatalog(catalogFile);
    const entry = catalog.definitions.find((candidate) => candidate.logicalType === 'criterion-allocator')!;
    const artifact = JSON.parse(await readFile(resolveCatalogArtifact(catalogFile, entry), 'utf8')) as { payload: { jsonSchema: Record<string, unknown> } };
    const commonTypes = JSON.parse(await readFile(join(process.cwd(), 'modules/core/schemas/common-types/core-common-types.schema.json'), 'utf8')) as Record<string, unknown>;
    const validator = new SchemaValidator({ trustedSchemas: [commonTypes] });
    const cases = [
      (() => { const value = clone(validPayload); value.allocationPolicyVersion = 'phase09-criterion-allocator@2.0.0'; return value; })(),
      (() => { const value = clone(validPayload); value.maxRetries = 9; return value; })(),
      (() => { const value = clone(validPayload) as typeof validPayload & { approved?: boolean }; value.approved = true; return value; })(),
    ];
    for (const value of cases) expect(validator.validate(artifact.payload.jsonSchema, document(value)).valid).toBe(false);
  });
});