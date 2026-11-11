import { createHash } from 'node:crypto';

export const SNAPSHOT_CANONICAL_FORMAT_VERSION = 1;
export const SNAPSHOT_DIGEST_ALGORITHM = 'sha256';

export type SnapshotComponentKind = 'base-commit' | 'committed-tree' | 'index-tree' | 'tracked-patch' | 'untracked-manifest' | 'submodule-gitlinks' | 'configuration' | 'lockfile' | 'toolchain' | 'image' | 'environment' | 'limitations';
export interface SnapshotComponentInput { readonly kind: SnapshotComponentKind; readonly digest: string; readonly availability: 'available' | 'unavailable'; readonly value?: unknown; }
export interface SnapshotCanonicalInput {
  readonly repository: { readonly authority: string; readonly objectFormat: 'sha1' | 'sha256'; readonly baseCommitOid: string; readonly repositoryId?: string; };
  readonly components: readonly SnapshotComponentInput[];
  readonly completeness: 'complete' | 'partial' | 'unavailable';
  readonly exclusions?: readonly string[];
}
export interface CanonicalSnapshot { readonly formatVersion: number; readonly algorithm: 'sha256'; readonly canonicalPayload: string; readonly canonicalDigest: string; }

/** Module-owned, versioned content identity. Provenance (actor/time/local path) is intentionally excluded. */
export function canonicalizeSnapshot(input: SnapshotCanonicalInput): CanonicalSnapshot {
  const componentKinds = new Set<string>();
  const components = input.components.map((component) => {
    if (componentKinds.has(component.kind)) throw new Error(`Duplicate snapshot component kind '${component.kind}'.`);
    componentKinds.add(component.kind);
    if (!/^[a-f0-9]{64}$/u.test(component.digest)) throw new Error(`Snapshot component '${component.kind}' must use a lowercase SHA-256 digest.`);
    return { availability: component.availability, digest: component.digest, kind: component.kind, ...(component.value === undefined ? {} : { value: normalize(component.value) }) };
  }).sort((left, right) => left.kind.localeCompare(right.kind));
  const payload = {
    algorithm: SNAPSHOT_DIGEST_ALGORITHM,
    components,
    completeness: input.completeness,
    exclusions: [...new Set(input.exclusions ?? [])].sort(),
    formatVersion: SNAPSHOT_CANONICAL_FORMAT_VERSION,
    repository: normalize(input.repository),
  };
  const canonicalPayload = canonicalJson(payload);
  return { formatVersion: SNAPSHOT_CANONICAL_FORMAT_VERSION, algorithm: SNAPSHOT_DIGEST_ALGORITHM, canonicalPayload, canonicalDigest: createHash(SNAPSHOT_DIGEST_ALGORITHM).update(canonicalPayload, 'utf8').digest('hex') };
}

/** Recursive JCS-style object-key order; strings are JSON escaped without line-ending rewriting. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number') { if (!Number.isFinite(value)) throw new Error('Canonical snapshot values cannot contain non-finite numbers.'); return JSON.stringify(value); }
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (typeof value === 'object') return `{${Object.entries(value as Record<string, unknown>).sort(([left], [right]) => left.localeCompare(right)).map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(',')}}`;
  throw new Error(`Canonical snapshot values cannot contain ${typeof value}.`);
}

function normalize(value: unknown): unknown {
  if (typeof value === 'string') return value.replace(/\r\n?/gu, '\n');
  if (Array.isArray(value)) return value.map(normalize);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, item]) => [key, normalize(item)]));
  return value;
}