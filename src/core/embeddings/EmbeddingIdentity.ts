import { createHash } from 'node:crypto';

/**
 * Durable identity for the exact vector stored on one record version (P5B-01).
 *
 * The vector itself is intentionally not compared: provider/model, dimensions, and
 * the hash of the exact submitted embedding text identify the conditions under which
 * it was produced. `embeddedAt` records provenance time but does not affect staleness.
 */
export interface StoredEmbeddingIdentity {
  readonly embeddingState: 'pending' | 'completed' | 'failed';
  readonly embeddingTextHash?: string | null;
  readonly embeddingProvider?: string | null;
  readonly embeddingModel?: string | null;
  readonly embeddingDimensions?: number | null;
}

/** The identity expected for a candidate embedding text and configured model. */
export interface ExpectedEmbeddingIdentity {
  readonly embeddingTextHash: string;
  readonly embeddingProvider: string;
  readonly embeddingModel: string;
  readonly embeddingDimensions: number;
}

export const EMBEDDING_IDENTITY_STALE_REASONS = [
  'EMBEDDING_NOT_COMPLETED',
  'EMBEDDING_TEXT_HASH_MISSING',
  'EMBEDDING_TEXT_HASH_MISMATCH',
  'EMBEDDING_PROVIDER_MISSING',
  'EMBEDDING_PROVIDER_MISMATCH',
  'EMBEDDING_MODEL_MISSING',
  'EMBEDDING_MODEL_MISMATCH',
  'EMBEDDING_DIMENSIONS_MISSING',
  'EMBEDDING_DIMENSIONS_MISMATCH',
] as const;

export type EmbeddingIdentityStaleReason = (typeof EMBEDDING_IDENTITY_STALE_REASONS)[number];

export interface EmbeddingIdentityComparison {
  readonly stale: boolean;
  readonly reasons: readonly EmbeddingIdentityStaleReason[];
}

/** Return the canonical SHA-256 identity for the exact text sent to a provider. */
export function embeddingTextHash(text: string): string {
  return `sha256:${createHash('sha256').update(text, 'utf8').digest('hex')}`;
}

/**
 * Compare a stored per-version identity to the identity required now.
 *
 * Reasons are stable and ordered by identity field so callers can surface a precise
 * stale cause without treating a missing/incomplete historical row as current.
 */
export function compareEmbeddingIdentity(
  stored: StoredEmbeddingIdentity,
  expected: ExpectedEmbeddingIdentity,
): EmbeddingIdentityComparison {
  const reasons: EmbeddingIdentityStaleReason[] = [];
  if (stored.embeddingState !== 'completed') reasons.push('EMBEDDING_NOT_COMPLETED');
  compareStringIdentity(reasons, stored.embeddingTextHash, expected.embeddingTextHash,
    'EMBEDDING_TEXT_HASH_MISSING', 'EMBEDDING_TEXT_HASH_MISMATCH');
  compareStringIdentity(reasons, stored.embeddingProvider, expected.embeddingProvider,
    'EMBEDDING_PROVIDER_MISSING', 'EMBEDDING_PROVIDER_MISMATCH');
  compareStringIdentity(reasons, stored.embeddingModel, expected.embeddingModel,
    'EMBEDDING_MODEL_MISSING', 'EMBEDDING_MODEL_MISMATCH');
  if (stored.embeddingDimensions === null || stored.embeddingDimensions === undefined) {
    reasons.push('EMBEDDING_DIMENSIONS_MISSING');
  } else if (stored.embeddingDimensions !== expected.embeddingDimensions) {
    reasons.push('EMBEDDING_DIMENSIONS_MISMATCH');
  }
  return { stale: reasons.length > 0, reasons };
}

function compareStringIdentity(
  reasons: EmbeddingIdentityStaleReason[],
  actual: string | null | undefined,
  expected: string,
  missing: EmbeddingIdentityStaleReason,
  mismatch: EmbeddingIdentityStaleReason,
): void {
  if (actual === null || actual === undefined || actual === '') {
    reasons.push(missing);
  } else if (actual !== expected) {
    reasons.push(mismatch);
  }
}