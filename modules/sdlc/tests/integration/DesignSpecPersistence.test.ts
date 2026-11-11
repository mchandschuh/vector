import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PostgresStorageProvider } from '../../../../src/core/storage/postgres/PostgresStorageProvider.js';
import { createContext } from '../../../../src/core/cli/ContextFactory.js';
import { InMemoryModuleRegistry } from '../../../../src/core/modules/moduleRegistry.js';
import { vdbDomainModule } from '../../index.mjs';

const configured = Boolean(process.env.VDB_DB_USER && process.env.VDB_DB_NAME);
const run = configured ? describe : describe.skip;
const suffix = randomUUID().replaceAll('-', '').slice(0, 10);
const namespace = `p960_${suffix}`;
const exact = (logicalId: string, recordId = `${logicalId}-v1`, version = 1) => ({ namespace, logicalId, recordId, version });
const digest = `sha256:${'a'.repeat(64)}`;
const payload = () => ({ contractVersion: 1, product: exact('feature.product'), designScope: { key: 'DSCOPE-product', statement: 'Product system design.' }, lifecycle: 'proposed', governingPolicy: { id: 'phase09-design-spec', version: '1.0.0', digest }, producer: { kind: 'human', id: 'designer' }, finalizationAuthority: { kind: 'human', id: 'design-owner' }, sourceRefs: [exact('decision.architecture')], inputDigest: digest, assumptions: [], exclusions: [], unresolvedIssueRefs: [], sectionApplicability: [{ section: 'context', disposition: 'deferred-to-owner', rationale: 'P9-61 owns populated context.', blockerRefs: [] }], concerns: [], actors: [], externalSystems: [], flows: [], components: [], dataEntities: [], views: [], interfaces: [], stateMachines: [], qualityScenarios: [], obligations: [], failures: [], observability: [], traceability: [] });

run('P9-60 generic design-spec persistence', () => {
  let storage: PostgresStorageProvider; let built: ReturnType<typeof createContext>;
  beforeAll(async () => {
    const config: any = { provider: 'postgresql', database: { host: process.env.VDB_DB_HOST || '127.0.0.1', port: Number(process.env.VDB_DB_PORT || 5432), database: process.env.VDB_DB_NAME, user: process.env.VDB_DB_USER, password: process.env.VDB_DB_PASSWORD || '', ssl: false }, embedding: { provider: 'openrouter', model: 'test', apiKey: 'test', dimensions: 1536 }, logging: { level: 'error', format: 'text' }, modules: { trustedLocalRoots: [], allowPackageResolution: false, requiredIntegrity: true, installCandidates: [] }, cwd: process.cwd(), resolvedAt: new Date() };
    storage = new PostgresStorageProvider(config); await storage.migrate();
    const registry = new InMemoryModuleRegistry(); registry.register({ module: vdbDomainModule, source: { moduleId: 'sdlc', moduleVersion: '1.0.0', sourceKind: 'local-path', sourceLocation: `${process.cwd()}/modules/sdlc`, canonicalSourceLocation: `${process.cwd()}/modules/sdlc`, entrypoint: 'index.mjs', apiVersion: 1, verifiedAt: new Date().toISOString(), discovery: 'bootstrap-configured' } as any });
    built = createContext({ config, storage, namespace, moduleRegistry: registry, dryRun: false, jsonMode: true }); await built.context.namespaces.create(namespace, 'P9-60 integration'); await built.context.moduleInstallations.install({ moduleId: 'sdlc', namespace });
  });
  afterAll(async () => {
    if (built) await built.context.namespaces.delete(namespace, true);
    if (built) await built.close();
    if (storage) {
      const check = new PostgresStorageProvider((storage as any).config ?? { provider: 'postgresql', database: { host: process.env.VDB_DB_HOST || '127.0.0.1', port: Number(process.env.VDB_DB_PORT || 5432), database: process.env.VDB_DB_NAME, user: process.env.VDB_DB_USER, password: process.env.VDB_DB_PASSWORD || '', ssl: false }, embedding: { provider: 'openrouter', model: 'test', apiKey: 'test', dimensions: 1536 }, logging: { level: 'error', format: 'text' }, modules: { trustedLocalRoots: [], allowPackageResolution: false, requiredIntegrity: true, installCandidates: [] }, cwd: process.cwd(), resolvedAt: new Date() } as any);
      await expect(check.query('SELECT 1 FROM namespaces WHERE name=$1', [namespace])).resolves.toEqual([]);
      await check.close();
    }
  });

  it('persists a proposal, rejects current authority without state, and creates an immutable successor', async () => {
    const created: any = await built.context.records.create({ namespace, logicalType: 'design-spec', recordKind: 'internal', logicalId: 'design.product', title: 'Product design', payload: payload() });
    const before = await storage.query('SELECT record_id FROM record_versions WHERE namespace=$1 AND logical_id=$2', [namespace, 'design.product']);
    await expect(built.context.records.create({ namespace, logicalType: 'design-spec', recordKind: 'internal', logicalId: 'design.invalid', title: 'Invalid', payload: { ...payload(), lifecycle: 'current' } })).rejects.toBeTruthy();
    await expect(storage.query('SELECT logical_id FROM logical_records WHERE namespace=$1 AND logical_id=$2', [namespace, 'design.invalid'])).resolves.toEqual([]);
    const updated: any = await built.context.records.update('design.product', { expectedVersion: created.version, payload: { ...payload(), assumptions: [{ id: 'ASM-new', statement: 'Updated exact source assumption.' }] }, changeReason: 'P9-60 successor' }, namespace);
    expect(updated.version).toBe(2); expect(before).toHaveLength(1);
  });
});