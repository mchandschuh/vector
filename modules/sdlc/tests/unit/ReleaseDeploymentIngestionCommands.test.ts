import { describe, expect, it } from 'vitest';
import { createReleaseDeploymentIngestionCommands } from '../../src/ReleaseDeploymentIngestionCommands.mjs';
import { ReleaseManifestError } from '../../src/ReleaseDeploymentManifestParser.mjs';

const baseManifest = {
  manifestId: 'm-2026-09-11-001',
  capturedAt: '2026-09-11T00:00:00Z',
  sourceAuthority: { system: 'ci', externalId: 'job-42' },
  actorKind: 'service',
  actorId: 'ci-runner-1',
  release: {
    namespace: 'rdi-svc',
    logicalId: 'r1',
    title: 'Release r1',
    payload: { version: '1.0.0', status: 'published' },
  },
};

const permissiveResolver = { resolve: (input: { predicate: string } | string) => ({ predicate: typeof input === 'string' ? input : input.predicate, logicalId: `relationship_definition_sdlc_${typeof input === 'string' ? input : input.predicate}` }) };

describe('SDLC release-deployment ingest command factory', () => {
  it('exposes one command named "sdlc release-deployment ingest" with a closed inputSchema and supportsCommandFile: true', () => {
    const [command] = createReleaseDeploymentIngestionCommands({});
    expect(command.name).toBe('sdlc release-deployment ingest');
    expect(command.command).toBe('sdlc release-deployment ingest');
    expect(command.supportsCommandFile).toBe(true);
    expect(command.inputSchema.additionalProperties).toBe(false);
  });

  it('throws when context.mutationPlans is missing', async () => {
    const [command] = createReleaseDeploymentIngestionCommands({});
    await expect(command.run(baseManifest, { namespace: 'rdi-svc' })).rejects.toThrow(/mutationPlans/);
  });

  it('throws when context.namespace is missing', async () => {
    const [command] = createReleaseDeploymentIngestionCommands({});
    await expect(command.run(baseManifest, { mutationPlans: { execute: async () => ({ operationReceipts: [] }) } })).rejects.toThrow(/namespace/);
  });

  it('calls context.mutationPlans.execute(plan) exactly once on a valid manifest and returns an ingested receipt', async () => {
    const [command] = createReleaseDeploymentIngestionCommands({});
    const plans: any[] = [];
    const executeMock = async (plan: any) => { plans.push(plan); return { operationReceipts: [{ ref: 'release_main', op: 'create-record', resultId: 'rec-r1' }] }; };
    const result = await command.run(baseManifest, { namespace: 'rdi-svc', dryRun: false, mutationPlans: { execute: executeMock }, relationshipDefinitionResolver: permissiveResolver });
    expect(result).toMatchObject({ status: 'ingested', persisted: true, manifestId: 'm-2026-09-11-001' });
    expect(plans).toHaveLength(1);
    expect(plans[0].operations.some((op: any) => op.op === 'create-record' && op.ref === 'release_main')).toBe(true);
  });

  it('returns a planned receipt on dryRun and never calls execute', async () => {
    const [command] = createReleaseDeploymentIngestionCommands({});
    const executeMock = async () => { throw new Error('must not write'); };
    const result = await command.run(baseManifest, { namespace: 'rdi-svc', dryRun: true, mutationPlans: { execute: executeMock }, relationshipDefinitionResolver: permissiveResolver });
    expect(result).toMatchObject({ status: 'planned', dryRun: true, persisted: false, manifestId: 'm-2026-09-11-001' });
    expect(result.operationCount).toBeGreaterThan(0);
    expect(Array.isArray(result.aliasRefs)).toBe(true);
  });

  it('remaps a MUTATION_PLAN_CONFLICT from core to RELEASE_MANIFEST_IDENTITY_CONFLICT', async () => {
    const [command] = createReleaseDeploymentIngestionCommands({});
    const conflictError: any = new Error('idempotency conflict'); conflictError.code = 'MUTATION_PLAN_CONFLICT';
    const executeMock = async () => { throw conflictError; };
    try {
      await command.run(baseManifest, { namespace: 'rdi-svc', dryRun: false, mutationPlans: { execute: executeMock }, relationshipDefinitionResolver: permissiveResolver });
      throw new Error('expected throw');
    } catch (error) {
      expect(error).toBeInstanceOf(ReleaseManifestError);
      expect((error as ReleaseManifestError).reasonCode).toBe('RELEASE_MANIFEST_IDENTITY_CONFLICT');
      expect((error as any).manifestId).toBe('m-2026-09-11-001');
    }
  });

  it('remaps a MUTATION_PLAN_INVALID from core to RELEASE_MANIFEST_INVALID (envelope-shape issues), preserving issues', async () => {
    const [command] = createReleaseDeploymentIngestionCommands({});
    const invalidError: any = new Error('plan invalid'); invalidError.code = 'MUTATION_PLAN_INVALID'; invalidError.issues = ['operation ref "x" is duplicated.'];
    const executeMock = async () => { throw invalidError; };
    try {
      await command.run(baseManifest, { namespace: 'rdi-svc', dryRun: false, mutationPlans: { execute: executeMock }, relationshipDefinitionResolver: permissiveResolver });
      throw new Error('expected throw');
    } catch (error) {
      expect((error as ReleaseManifestError).reasonCode).toBe('RELEASE_MANIFEST_INVALID');
      expect((error as any).originalIssues).toEqual(['operation ref "x" is duplicated.']);
    }
  });

  it('rejects an unknown predicate before the plan is submitted', async () => {
    const [command] = createReleaseDeploymentIngestionCommands({});
    const strictResolver = { resolve: (input: { predicate: string } | string) => { const predicate = typeof input === 'string' ? input : input.predicate; if (predicate !== 'releaseContains') throw new Error('unknown'); return { predicate }; } };
    const executeMock = async () => { throw new Error('must not write'); };
    try {
      await command.run({ ...baseManifest, deployments: [{ logicalId: 'd1', payload: { environment: 'prod', status: 'succeeded', externalReferences: [{ system: 'k8s', externalId: 'c1' }] }, deployedRelease: { namespace: 'rdi-svc', logicalId: 'r1' } }] }, { namespace: 'rdi-svc', dryRun: false, mutationPlans: { execute: executeMock }, relationshipDefinitionResolver: strictResolver });
      throw new Error('expected throw');
    } catch (error) {
      expect(error).toBeInstanceOf(ReleaseManifestError);
      expect((error as ReleaseManifestError).reasonCode).toBe('RELEASE_MANIFEST_PREDICATE_UNDEFINED');
    }
  });
});
