import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ModuleIntegrityError, ModuleSourceRejectedError, NodeModuleLoader, NodeModuleSourceVerifier } from '../../../src/core/contracts/index.js';

const root = await mkdtemp(join(tmpdir(), 'vector-module-source-audit-'));
const trusted = join(root, 'trusted'); const outside = join(root, 'outside');
await Promise.all([mkdir(trusted), mkdir(outside)]);
const manifest = (id = 'audit-module') => `export const vdbDomainModule = { apiVersion: 1, id: '${id}', version: '1.0.0', describe: 'Audit module.', commands: [], schemas: [], relationshipDefinitions: [] };`;
const createModule = async (base: string, name: string, id = 'audit-module') => { const directory = join(base, name); await mkdir(directory, { recursive: true }); await writeFile(join(directory, 'module.mjs'), manifest(id)); return directory; };
const inside = await createModule(trusted, 'inside'); const entrypointEscape = await createModule(trusted, 'entrypoint-escape'); const escaped = await createModule(outside, 'escaped');
await symlink(escaped, join(trusted, 'symlink-escape'));
await symlink(join(escaped, 'module.mjs'), join(entrypointEscape, 'entrypoint-escape.mjs'));
const verifier = new NodeModuleSourceVerifier({ resolutionBase: root });
const policy = { trustedLocalRoots: [trusted], allowPackageResolution: false, requiredIntegrity: false };
const source = (sourceLocation: string, overrides: Record<string, unknown> = {}) => ({ moduleId: 'audit-module', moduleVersion: '1.0.0', sourceKind: 'local-path' as const, sourceLocation, entrypoint: 'module.mjs', ...overrides });
const rejected = async (input: Parameters<typeof verifier.verify>[0], sourcePolicy = policy) => { try { await verifier.verify(input, sourcePolicy); return false; } catch (error) { return error instanceof ModuleSourceRejectedError; } };
try {
  const verified = await verifier.verify(source('./trusted/inside'), policy);
  const load = await new NodeModuleLoader().loadVerified(verified);
  const integrityRejected = await (async () => { try { await verifier.verify(source('./trusted/inside', { sourceIntegrity: 'sha256:bad' }), { ...policy, requiredIntegrity: true }); return false; } catch (error) { return error instanceof ModuleIntegrityError; } })();
  const packageDir = join(root, 'node_modules', '@audit', 'module'); await mkdir(packageDir, { recursive: true }); await writeFile(join(packageDir, 'package.json'), '{"name":"@audit/module"}'); await writeFile(join(packageDir, 'module.mjs'), manifest());
  const packageInput = source('@audit/module', { sourceKind: 'package' as const });
  const packageDenied = await rejected(packageInput);
  const packageVerified = await verifier.verify(packageInput, { ...policy, allowPackageResolution: true });
  await writeFile(join(inside, 'invalid.mjs'), 'export const notAManifest = {};');
  const invalid = await verifier.verify(source('./trusted/inside', { entrypoint: 'invalid.mjs' }), policy);
  const manifestRejected = await (async () => { try { await new NodeModuleLoader().loadVerified(invalid); return false; } catch (error) { return error instanceof ModuleSourceRejectedError; } })();
  process.stdout.write(`${JSON.stringify({ trustedRoot: verified.canonicalSourceLocation === inside, symlinkAndTraversal: await rejected(source('./trusted/symlink-escape')) && await rejected(source('./trusted/entrypoint-escape', { entrypoint: 'entrypoint-escape.mjs' })) && await rejected(source('./trusted/inside', { entrypoint: '../outside/module.mjs' })), packagePolicy: packageDenied && packageVerified.sourceKind === 'package', integrity: integrityRejected, esmImport: load.module.id === 'audit-module', manifest: manifestRejected })}\n`);
} finally { await rm(root, { recursive: true, force: true }); }