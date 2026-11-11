import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { lstat, readdir, realpath, readFile, stat } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { LoadedModuleSource } from './moduleIdentity.js';
import { ModuleIntegrityError, ModuleSourceRejectedError } from './moduleErrors.js';
import type { DeclaredModuleSource, ModuleSourceTrustPolicy, NodeModuleSourceVerifierOptions } from './moduleSourceVerifier.js';

const EXECUTABLE_EXTENSIONS = new Set(['.js', '.mjs', '.cjs']);
const BARE_PACKAGE = /^(?:@[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*|[a-z0-9][a-z0-9._-]*)$/;

/** Node filesystem verifier. It performs no executable import. */
export class NodeModuleSourceVerifier {
  private readonly now: () => string;
  constructor(private readonly options: NodeModuleSourceVerifierOptions) { this.now = options.now ?? (() => new Date().toISOString()); }

  async verify(source: DeclaredModuleSource, policy: ModuleSourceTrustPolicy): Promise<LoadedModuleSource> {
    const resolved = source.sourceKind === 'local-path'
      ? await this.resolveLocal(source, policy)
      : await this.resolvePackage(source, policy);
    const actual = await treeIntegrity(resolved.root, source);
    if (policy.requiredIntegrity !== false && !source.sourceIntegrity) {
      throw new ModuleIntegrityError({ moduleId: source.moduleId, expected: 'sha256:<required>', actual, sourceLocation: source.sourceLocation });
    }
    if (source.sourceIntegrity && source.sourceIntegrity !== actual) {
      throw new ModuleIntegrityError({ moduleId: source.moduleId, expected: source.sourceIntegrity, actual, algorithm: 'sha256', sourceLocation: source.sourceLocation });
    }
    return { moduleId: source.moduleId, moduleVersion: source.moduleVersion ?? '0.0.0', sourceKind: source.sourceKind, sourceLocation: source.sourceLocation, canonicalSourceLocation: resolved.root, entrypoint: resolved.entrypoint, sourceIntegrity: actual, apiVersion: 1, verifiedAt: this.now(), discovery: 'bootstrap-configured' };
  }

  private async resolveLocal(source: DeclaredModuleSource, policy: ModuleSourceTrustPolicy): Promise<ResolvedSource> {
    rejectPathLikeSource(source);
    const roots = await Promise.all(policy.trustedLocalRoots.map((root) => realpath(root).catch(() => this.reject(source, 'configured trusted root does not exist'))));
    const root = await realpath(resolve(this.options.resolutionBase, source.sourceLocation)).catch(() => this.reject(source, 'local module directory does not exist'));
    const trusted = roots.find((candidate) => containedBy(root, candidate));
    if (!trusted) this.reject(source, 'local module directory is outside configured trusted roots', { trustedLocalRoots: policy.trustedLocalRoots });
    return this.resolveEntrypoint(source, root, trusted!);
  }

  private async resolvePackage(source: DeclaredModuleSource, policy: ModuleSourceTrustPolicy): Promise<ResolvedSource> {
    if (!policy.allowPackageResolution) this.reject(source, 'package resolution is disabled by configured trust policy', { allowPackageResolution: false });
    if (!BARE_PACKAGE.test(source.sourceLocation)) this.reject(source, 'package source must be a bare package name without subpaths or URL syntax');
    const require = createRequire(pathToFileURL(resolve(this.options.resolutionBase, 'package.json')).href);
    let manifest: string;
    try { manifest = require.resolve(`${source.sourceLocation}/package.json`); }
    catch { this.reject(source, 'package cannot be resolved from the configured resolution base'); }
    const root = await realpath(dirname(manifest!)).catch(() => this.reject(source, 'resolved package root does not exist'));
    return this.resolveEntrypoint(source, root, root);
  }

  private async resolveEntrypoint(source: DeclaredModuleSource, root: string, boundary: string): Promise<ResolvedSource> {
    const entrypoint = normalizeEntrypoint(source);
    const candidate = resolve(root, entrypoint);
    if (!containedBy(candidate, root)) this.reject(source, 'entrypoint escapes its module root');
    const canonicalEntrypoint = await realpath(candidate).catch(() => this.reject(source, 'entrypoint does not exist'));
    if (!containedBy(canonicalEntrypoint, root) || !containedBy(canonicalEntrypoint, boundary)) this.reject(source, 'entrypoint symlink escapes its trusted root');
    const metadata = await stat(canonicalEntrypoint).catch(() => this.reject(source, 'entrypoint cannot be statted'));
    if (!metadata.isFile()) this.reject(source, 'entrypoint must be a regular file');
    const extension = canonicalEntrypoint.slice(canonicalEntrypoint.lastIndexOf('.'));
    if (!EXECUTABLE_EXTENSIONS.has(extension)) this.reject(source, 'entrypoint must end in .js, .mjs, or .cjs');
    return { root, entrypoint: relative(root, canonicalEntrypoint).split(sep).join('/') };
  }

  private reject(source: DeclaredModuleSource, reason: string, policy: Partial<ModuleSourceTrustPolicy> = {}): never {
    throw new ModuleSourceRejectedError({ moduleId: source.moduleId, sourceKind: source.sourceKind, sourceLocation: source.sourceLocation, reason, trustedLocalRoots: policy.trustedLocalRoots, allowPackageResolution: policy.allowPackageResolution });
  }
}

interface ResolvedSource { readonly root: string; readonly entrypoint: string; }
function containedBy(candidate: string, root: string): boolean { return candidate === root || candidate.startsWith(`${root}${sep}`); }
function rejectPathLikeSource(source: DeclaredModuleSource): void {
  if (!source.sourceLocation.trim() || source.sourceLocation.includes('\0') || /^[a-z][a-z0-9+.-]*:/i.test(source.sourceLocation)) throw new ModuleSourceRejectedError({ moduleId: source.moduleId, sourceKind: source.sourceKind, sourceLocation: source.sourceLocation, reason: 'local source must be a non-empty filesystem path, not a URL' });
}
function normalizeEntrypoint(source: DeclaredModuleSource): string {
  const value = source.entrypoint;
  if (!value || !value.trim() || value.includes('\0') || isAbsolute(value) || /^[a-z][a-z0-9+.-]*:/i.test(value) || value.includes('?') || value.includes('#') || value.split(/[\\/]/).includes('..')) throw new ModuleSourceRejectedError({ moduleId: source.moduleId, sourceKind: source.sourceKind, sourceLocation: source.sourceLocation, reason: 'entrypoint must be a non-empty relative path without traversal or URL syntax' });
  return value.split(/[\\/]/).filter(Boolean).join('/');
}
async function treeIntegrity(root: string, source: DeclaredModuleSource): Promise<string> {
  const entries: string[] = [];
  async function visit(directory: string): Promise<void> {
    for (const entry of (await readdir(directory, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.name === '.git') continue;
      const path = resolve(directory, entry.name); const info = await lstat(path);
      if (info.isSymbolicLink()) throw new ModuleSourceRejectedError({ moduleId: source.moduleId, sourceKind: source.sourceKind, sourceLocation: source.sourceLocation, reason: 'module source tree contains a symbolic link' });
      if (info.isDirectory()) await visit(path);
      else if (info.isFile()) entries.push(path);
    }
  }
  await visit(root);
  const hash = createHash('sha256');
  for (const path of entries) { const name = relative(root, path).split(sep).join('/'); const data = await readFile(path); hash.update(`${Buffer.byteLength(name)}:${name}:${data.byteLength}:`); hash.update(data); }
  return `sha256:${hash.digest('hex')}`;
}