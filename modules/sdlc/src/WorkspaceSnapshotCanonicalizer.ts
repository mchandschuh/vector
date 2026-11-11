import { createHash } from 'node:crypto';
import { canonicalJson } from './SnapshotCanonicalizer.js';

export const WORKSPACE_SNAPSHOT_CANONICAL_FORMAT_VERSION = 1;
export const WORKSPACE_SNAPSHOT_DIGEST_ALGORITHM = 'sha256';

export interface WorkspaceSnapshotRepositoryInput {
  readonly repository: { readonly namespace: string; readonly logicalId: string; readonly expectedLogicalType?: string };
  readonly objectFormat: 'sha1' | 'sha256' | 'other';
  readonly oid: string;
  readonly dirtyState: 'clean' | 'dirty' | 'unknown';
  readonly dirtyDigest?: { readonly algorithm: string; readonly value: string };
}
export interface WorkspaceSnapshotCanonicalInput {
  readonly repositories: readonly WorkspaceSnapshotRepositoryInput[];
  /** Workspace-level dirty/configuration/toolchain inputs beyond any one repository. */
  readonly workspaceInputs?: readonly { readonly kind: string; readonly digest: string; readonly availability: 'available' | 'unavailable'; readonly value?: unknown }[];
}
export interface CanonicalWorkspaceSnapshot { readonly formatVersion: number; readonly algorithm: 'sha256'; readonly canonicalPayload: string; readonly canonicalDigest: string; }

/** Module-owned, versioned workspace content identity composing already-verified per-repository revisions. */
export function canonicalizeWorkspaceSnapshot(input: WorkspaceSnapshotCanonicalInput): CanonicalWorkspaceSnapshot {
  if (input.repositories.length === 0) throw new Error('A workspace snapshot must include at least one repository.');
  const seen = new Set<string>();
  const repositories = input.repositories.map((entry) => {
    const key = `${entry.repository.namespace}\u0000${entry.repository.logicalId}`;
    if (seen.has(key)) throw new Error(`Duplicate workspace snapshot repository '${entry.repository.namespace}/${entry.repository.logicalId}'.`);
    seen.add(key);
    if (!/^[a-f0-9]{1,64}$/iu.test(entry.oid)) throw new Error(`Workspace snapshot repository '${entry.repository.logicalId}' must use a hex object identifier.`);
    // Repository identity/OID/dirty-state fields are controlled identifiers, not
    // free text, so no CRLF normalization is required for this branch (unlike the
    // arbitrary `workspaceInputs[].value` payloads normalized below).
    return {
      repository: { namespace: entry.repository.namespace, logicalId: entry.repository.logicalId, ...(entry.repository.expectedLogicalType === undefined ? {} : { expectedLogicalType: entry.repository.expectedLogicalType }) },
      objectFormat: entry.objectFormat,
      oid: entry.oid,
      dirtyState: entry.dirtyState,
      ...(entry.dirtyDigest === undefined ? {} : { dirtyDigest: entry.dirtyDigest }),
    };
  }).sort((left, right) => canonicalSortKey(left).localeCompare(canonicalSortKey(right)));
  const workspaceKinds = new Set<string>();
  const workspaceInputs = (input.workspaceInputs ?? []).map((component) => {
    if (workspaceKinds.has(component.kind)) throw new Error(`Duplicate workspace snapshot input kind '${component.kind}'.`);
    workspaceKinds.add(component.kind);
    if (!/^[a-f0-9]{64}$/u.test(component.digest)) throw new Error(`Workspace snapshot input '${component.kind}' must use a lowercase SHA-256 digest.`);
    return { availability: component.availability, digest: component.digest, kind: component.kind, ...(component.value === undefined ? {} : { value: normalize(component.value) }) };
  }).sort((left, right) => left.kind.localeCompare(right.kind));
  const payload = { formatVersion: WORKSPACE_SNAPSHOT_CANONICAL_FORMAT_VERSION, algorithm: WORKSPACE_SNAPSHOT_DIGEST_ALGORITHM, repositories, workspaceInputs };
  const canonicalPayload = canonicalJson(payload);
  return { formatVersion: WORKSPACE_SNAPSHOT_CANONICAL_FORMAT_VERSION, algorithm: WORKSPACE_SNAPSHOT_DIGEST_ALGORITHM, canonicalPayload, canonicalDigest: createHash(WORKSPACE_SNAPSHOT_DIGEST_ALGORITHM).update(canonicalPayload, 'utf8').digest('hex') };
}

function canonicalSortKey(entry: { repository: { namespace: string; logicalId: string } }): string { return `${entry.repository.namespace}\u0000${entry.repository.logicalId}`; }

function normalize(value: unknown): unknown {
  if (typeof value === 'string') return value.replace(/\r\n?/gu, '\n');
  if (Array.isArray(value)) return value.map(normalize);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, item]) => [key, normalize(item)]));
  return value;
}
