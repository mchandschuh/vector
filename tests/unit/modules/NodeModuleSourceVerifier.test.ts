import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ModuleIntegrityError, ModuleSourceRejectedError, NodeModuleLoader, NodeModuleSourceVerifier, type DeclaredModuleSource } from '../../../src/core/contracts/index.js';

const directories: string[] = [];
const policy = (root: string, allowPackageResolution = false, requiredIntegrity = false) => ({ trustedLocalRoots: [root], allowPackageResolution, requiredIntegrity });

async function fixture(): Promise<{ base: string; trusted: string; outside: string }> {
  const base = await mkdtemp(join(tmpdir(), 'vector-source-test-')); directories.push(base);
  const trusted = join(base, 'trusted'); const outside = join(base, 'outside');
  await Promise.all([mkdir(trusted), mkdir(outside)]);
  return { base, trusted, outside };
}
async function module(root: string, id = 'fixture-module', version = '1.0.0'): Promise<string> {
  const directory = join(root, id); await mkdir(directory, { recursive: true });
  await writeFile(join(directory, 'module.mjs'), `export const vdbDomainModule = { apiVersion: 1, id: '${id}', version: '${version}', describe: 'Fixture module.', commands: [], schemas: [], relationshipDefinitions: [] };\n`);
  return directory;
}
function declared(sourceLocation: string, overrides: Partial<DeclaredModuleSource> = {}): DeclaredModuleSource {
  return { moduleId: 'fixture-module', moduleVersion: '1.0.0', sourceKind: 'local-path', sourceLocation, entrypoint: 'module.mjs', ...overrides };
}
function verifier(base: string): NodeModuleSourceVerifier { return new NodeModuleSourceVerifier({ resolutionBase: base, now: () => '2026-07-31T00:00:00.000Z' }); }

afterEach(async () => { await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true }))); });

describe('NodeModuleSourceVerifier', () => {
  it('canonicalizes a trusted local module and produces a stable calculated digest', async () => {
    const { base, trusted } = await fixture(); const directory = await module(trusted);
    const verified = await verifier(base).verify(declared('./trusted/fixture-module'), policy(trusted));
    expect(verified).toMatchObject({ canonicalSourceLocation: await resolve(directory), entrypoint: 'module.mjs', sourceIntegrity: expect.stringMatching(/^sha256:[0-9a-f]{64}$/), verifiedAt: '2026-07-31T00:00:00.000Z' });
  });

  it('rejects outside roots, traversal, and both source and entrypoint symlink escapes', async () => {
    const { base, trusted, outside } = await fixture(); const outsideModule = await module(outside); const inside = await module(trusted);
    await symlink(outsideModule, join(trusted, 'escaped-module'));
    await symlink(join(outsideModule, 'module.mjs'), join(inside, 'escaped.mjs'));
    const source = verifier(base);
    await expect(source.verify(declared('../outside/fixture-module'), policy(trusted))).rejects.toBeInstanceOf(ModuleSourceRejectedError);
    await expect(source.verify(declared('./trusted/escaped-module'), policy(trusted))).rejects.toBeInstanceOf(ModuleSourceRejectedError);
    await expect(source.verify(declared('./trusted/fixture-module', { entrypoint: 'escaped.mjs' }), policy(trusted))).rejects.toBeInstanceOf(ModuleSourceRejectedError);
    await expect(source.verify(declared('./trusted/fixture-module', { entrypoint: '../outside/module.mjs' }), policy(trusted))).rejects.toBeInstanceOf(ModuleSourceRejectedError);
  });

  it('requires and checks declared integrity before any loader is invoked', async () => {
    const { base, trusted } = await fixture(); await module(trusted); const source = verifier(base);
    const optional = await source.verify(declared('./trusted/fixture-module'), policy(trusted));
    await expect(source.verify(declared('./trusted/fixture-module'), policy(trusted, false, true))).rejects.toBeInstanceOf(ModuleIntegrityError);
    await expect(source.verify(declared('./trusted/fixture-module', { sourceIntegrity: 'sha256:bad' }), policy(trusted, false, true))).rejects.toBeInstanceOf(ModuleIntegrityError);
    await expect(source.verify(declared('./trusted/fixture-module', { sourceIntegrity: optional.sourceIntegrity }), policy(trusted, false, true))).resolves.toMatchObject({ sourceIntegrity: optional.sourceIntegrity });
  });

  it('enforces package policy and resolves an allowed bare package deterministically', async () => {
    const { base, trusted } = await fixture(); const pkg = join(base, 'node_modules', '@fixture', 'domain');
    await mkdir(pkg, { recursive: true }); await writeFile(join(pkg, 'package.json'), '{"name":"@fixture/domain"}');
    await writeFile(join(pkg, 'module.mjs'), `export const vdbDomainModule = { apiVersion: 1, id: 'fixture-module', version: '1.0.0', describe: 'Fixture.', commands: [], schemas: [], relationshipDefinitions: [] };`);
    const source = verifier(base); const input = declared('@fixture/domain', { sourceKind: 'package' });
    await expect(source.verify(input, policy(trusted))).rejects.toBeInstanceOf(ModuleSourceRejectedError);
    await expect(source.verify(input, policy(trusted, true))).resolves.toMatchObject({ sourceKind: 'package', canonicalSourceLocation: pkg });
    await expect(source.verify(declared('@fixture/domain/module.mjs', { sourceKind: 'package' }), policy(trusted, true))).rejects.toBeInstanceOf(ModuleSourceRejectedError);
  });
});

describe('NodeModuleLoader', () => {
  it('imports a verified ESM manifest and rejects an ownership mismatch', async () => {
    const { base, trusted } = await fixture(); const directory = await module(trusted); const source = verifier(base);
    const verified = await source.verify(declared('./trusted/fixture-module'), policy(trusted));
    await expect(new NodeModuleLoader().loadVerified(verified)).resolves.toMatchObject({ module: { id: 'fixture-module' } });
    await writeFile(join(directory, 'module.mjs'), `export const vdbDomainModule = { apiVersion: 1, id: 'other-module', version: '1.0.0', describe: 'Bad fixture.', commands: [], schemas: [], relationshipDefinitions: [] };`);
    const invalid = await source.verify(declared('./trusted/fixture-module'), policy(trusted));
    await expect(new NodeModuleLoader().loadVerified(invalid)).rejects.toBeInstanceOf(ModuleSourceRejectedError);
  });

  it('rejects malformed workflow profile contributions during trusted loader admission', async () => {
    const { base, trusted } = await fixture(); await module(trusted); const source = verifier(base);
    await writeFile(join(trusted, 'fixture-module', 'module.mjs'), `export const vdbDomainModule = { apiVersion: 1, id: 'fixture-module', version: '1.0.0', describe: 'Bad profile fixture.', commands: [], schemas: [], relationshipDefinitions: [], workflowProfileDefinitions: [{ profileId: 'fixture.profile@1', declarationVersion: 1, moduleId: 'fixture-module', moduleVersion: '1.0.0', roleId: 'fixture', capabilityIds: ['cap.fixture'], allowedToolOperationIds: [], agentSettings: { systemPrompt: 'Fixture role.', modelChain: [{ provider: 'openrouter', model: 'openai/gpt-4o-mini' }] }, runnerConstraints: {}, filesystemPosture: 'none', networkPosture: 'none', outputContractId: 'fixture.v1', deniedAuthority: {}, successorPackagePolicy: {}, descriptorDigest: 'sha256:${'a'.repeat(64)}' }] };`);
    const verified = await source.verify(declared('./trusted/fixture-module'), policy(trusted));
    await expect(new NodeModuleLoader().loadVerified(verified)).rejects.toMatchObject({ details: { reason: expect.stringContaining('WORKFLOW_PROFILE_DIGEST_INVALID') } });
  });

  it('rejects an agent descriptor that claims a different verified source integrity', async () => {
    const { base, trusted } = await fixture(); await module(trusted); const source = verifier(base);
    await writeFile(join(trusted, 'fixture-module', 'module.mjs'), `export const vdbDomainModule = { apiVersion: 1, id: 'fixture-module', version: '1.0.0', describe: 'Bad tool fixture.', commands: [], schemas: [], relationshipDefinitions: [], agentToolDefinitions: [{ operationId: 'fixture.read@1', descriptorApiVersion: 1, moduleId: 'fixture-module', moduleVersion: '1.0.0', sourceIntegrity: 'sha256:${'f'.repeat(64)}', profileId: 'fixture.profile@1', profileDeclarationVersion: 1, requiredCapabilityIds: ['cap.read'], requestSchema: { $schema: 'https://json-schema.org/draft/2020-12/schema', title: 'Request', description: 'Request.', type: 'object', additionalProperties: false }, resultSchema: { $schema: 'https://json-schema.org/draft/2020-12/schema', title: 'Result', description: 'Result.', type: 'object', additionalProperties: false }, mutability: 'read-only', redactionPolicy: { maxInputBytes: 100, maxOutputBytes: 100, redactKeys: [] }, executorFactoryId: 'fixture-module.read.v1', description: 'Read.', systemPromptFragment: 'Use only the bounded read result.', documentation: { apiVersion: 1, summary: 'Read one bounded fixture value.', usages: ['Call this operation for the fixture value.'], whenToUse: 'Use when the fixture value is required.', relatedOperationIds: [] }, scopeRequirements: { attemptBound: true, targetBound: true, contextBound: true, leaseBound: true, sessionBound: true, expiresWithLease: true }, deniedAuthority: { canAnswerHumanQuestion: false, canApprove: false, canAccept: false, canExecute: false, canDispatch: false, canMutateWorkflow: false, canAccessStorage: false }, descriptorDigest: 'sha256:${'0'.repeat(64)}' }] };`);
    const verified = await source.verify(declared('./trusted/fixture-module'), policy(trusted));
    await expect(new NodeModuleLoader().loadVerified(verified)).rejects.toMatchObject({ details: { reason: expect.stringContaining('AGENT_TOOL_SOURCE_INTEGRITY_MISMATCH') } });
  });
});