import { describe, expect, it } from 'vitest';

import {
  buildAliasMergeUpdate,
  validateAliasMergeInput,
} from '../../src/RepositoryAliasMergeMutationPlanBuilder.mjs';

const baseAlias = {
  namespace: 'lib-auth-mirror',
  logicalId: 'auth-sdk-alias',
  logicalType: 'repository-alias',
  version: 4,
  payload: {
    canonicalCandidate: { namespace: 'lib-auth', logicalId: 'auth-sdk' },
    aliasUrl: 'https://github.com/org/auth-sdk',
    provider: 'github',
    reconciliationStatus: 'unreviewed',
    extensions: { mirror: true },
  },
  metadata: {
    timestamp: '2026-09-11T00:00:00.000Z',
    audit: { existing: 'preserve-me' },
  },
};

const mergedAt = '2026-09-11T01:02:03.000Z';

describe('validateAliasMergeInput (P4-10)', () => {
  it('rejects missing alias with ALIAS_MERGE_INPUT_INCOMPLETE', () => {
    const result = validateAliasMergeInput({
      into: { namespace: 'lib-auth', logicalId: 'auth-sdk' },
      actor: 'human:alice',
      reason: 'Confirmed mirror of canonical auth-sdk',
      aliasRecord: baseAlias,
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected not-ok');
    expect(result.error.code).toBe('ALIAS_MERGE_INPUT_INCOMPLETE');
  });

  it('rejects missing into with ALIAS_MERGE_INPUT_INCOMPLETE', () => {
    const result = validateAliasMergeInput({
      alias: { namespace: 'lib-auth-mirror', logicalId: 'auth-sdk-alias' },
      actor: 'human:alice',
      reason: 'Confirmed mirror of canonical auth-sdk',
      aliasRecord: baseAlias,
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected not-ok');
    expect(result.error.code).toBe('ALIAS_MERGE_INPUT_INCOMPLETE');
  });

  it('rejects missing actor with ALIAS_MERGE_INPUT_INCOMPLETE', () => {
    const result = validateAliasMergeInput({
      alias: { namespace: 'lib-auth-mirror', logicalId: 'auth-sdk-alias' },
      into: { namespace: 'lib-auth', logicalId: 'auth-sdk' },
      reason: 'Confirmed mirror of canonical auth-sdk',
      aliasRecord: baseAlias,
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected not-ok');
    expect(result.error.code).toBe('ALIAS_MERGE_INPUT_INCOMPLETE');
  });

  it('rejects missing reason with ALIAS_MERGE_INPUT_INCOMPLETE', () => {
    const result = validateAliasMergeInput({
      alias: { namespace: 'lib-auth-mirror', logicalId: 'auth-sdk-alias' },
      into: { namespace: 'lib-auth', logicalId: 'auth-sdk' },
      actor: 'human:alice',
      aliasRecord: baseAlias,
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected not-ok');
    expect(result.error.code).toBe('ALIAS_MERGE_INPUT_INCOMPLETE');
  });

  it('rejects bare local ID (no namespace) with ALIAS_MERGE_INPUT_INCOMPLETE', () => {
    const result = validateAliasMergeInput({
      alias: { namespace: '', logicalId: 'auth-sdk-alias' },
      into: { namespace: 'lib-auth', logicalId: 'auth-sdk' },
      actor: 'human:alice',
      reason: 'r',
      aliasRecord: baseAlias,
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected not-ok');
    expect(result.error.code).toBe('ALIAS_MERGE_INPUT_INCOMPLETE');
  });

  it('rejects an already-confirmed-duplicate alias with ALIAS_ALREADY_MERGED', () => {
    const result = validateAliasMergeInput({
      alias: { namespace: 'lib-auth-mirror', logicalId: 'auth-sdk-alias' },
      into: { namespace: 'lib-auth', logicalId: 'auth-sdk' },
      actor: 'human:alice',
      reason: 'r',
      aliasRecord: { ...baseAlias, payload: { ...baseAlias.payload, reconciliationStatus: 'confirmed-duplicate' } },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected not-ok');
    expect(result.error.code).toBe('ALIAS_ALREADY_MERGED');
  });

  it('rejects a canonicalCandidate mismatch with ALIAS_CANONICAL_MISMATCH', () => {
    const result = validateAliasMergeInput({
      alias: { namespace: 'lib-auth-mirror', logicalId: 'auth-sdk-alias' },
      into: { namespace: 'lib-auth', logicalId: 'different-canonical' },
      actor: 'human:alice',
      reason: 'r',
      aliasRecord: baseAlias,
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected not-ok');
    expect(result.error.code).toBe('ALIAS_CANONICAL_MISMATCH');
  });
});

describe('buildAliasMergeUpdate (P4-10)', () => {
  it('produces exactly one update DTO on the happy path with deterministic mergedInto', () => {
    const result = buildAliasMergeUpdate({
      alias: { namespace: 'lib-auth-mirror', logicalId: 'auth-sdk-alias' },
      into: { namespace: 'lib-auth', logicalId: 'auth-sdk' },
      actor: 'human:alice',
      reason: 'Confirmed mirror of canonical auth-sdk',
      aliasRecord: baseAlias,
      mergedAt,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    const { update, before, after } = result;

    expect(update.namespace).toBe('lib-auth-mirror');
    expect(update.logicalId).toBe('auth-sdk-alias');
    expect(update.expectedVersion).toBe(4);
    expect(update.payload.reconciliationStatus).toBe('confirmed-duplicate');
    expect(update.payload.canonicalCandidate).toEqual({ namespace: 'lib-auth', logicalId: 'auth-sdk' });
    expect(update.payload.provider).toBe('github');
    expect(update.payload.aliasUrl).toBe('https://github.com/org/auth-sdk');
    expect(update.payload.extensions).toEqual({ mirror: true });
    expect(update.changeReason).toBe('Confirmed mirror of canonical auth-sdk');
    expect(update.metadata.timestamp).toBe('2026-09-11T00:00:00.000Z');
    expect(update.metadata.audit.existing).toBe('preserve-me');
    expect(update.metadata.audit.mergedInto).toEqual({
      canonicalRef: { namespace: 'lib-auth', logicalId: 'auth-sdk' },
      actor: 'human:alice',
      reason: 'Confirmed mirror of canonical auth-sdk',
      beforeIdentity: { namespace: 'lib-auth-mirror', logicalId: 'auth-sdk-alias', version: 4 },
      afterIdentity: { namespace: 'lib-auth-mirror', logicalId: 'auth-sdk-alias', version: 5 },
      mergedAt,
    });

    expect(before.reconciliationStatus).toBe('unreviewed');
    expect(before.version).toBe(4);
    expect(after.reconciliationStatus).toBe('confirmed-duplicate');
    expect(after.version).toBe(5);
    expect(after.mergedInto).toEqual(update.metadata.audit.mergedInto);
  });

  it('emits a frozen, deterministic DTO across calls with the same inputs', () => {
    const input = {
      alias: { namespace: 'lib-auth-mirror', logicalId: 'auth-sdk-alias' },
      into: { namespace: 'lib-auth', logicalId: 'auth-sdk' },
      actor: 'human:alice',
      reason: 'Confirmed mirror of canonical auth-sdk',
      aliasRecord: baseAlias,
      mergedAt,
    };
    const first = buildAliasMergeUpdate(input);
    const second = buildAliasMergeUpdate(input);
    expect(first.ok).toBe(true);
    if (!first.ok) throw new Error('expected ok');
    if (!second.ok) throw new Error('expected ok');
    expect(first.update).toEqual(second.update);
    expect(Object.isFrozen(first.update)).toBe(true);
    expect(Object.isFrozen(first.update.payload)).toBe(true);
    expect(Object.isFrozen(first.update.metadata)).toBe(true);
    expect(Object.isFrozen(first.update.metadata.audit)).toBe(true);
    expect(Object.isFrozen(first.update.metadata.audit.mergedInto)).toBe(true);
  });

  it('returns ALIAS_CANONICAL_MISMATCH when --into disagrees with payload.canonicalCandidate', () => {
    const result = buildAliasMergeUpdate({
      alias: { namespace: 'lib-auth-mirror', logicalId: 'auth-sdk-alias' },
      into: { namespace: 'lib-auth', logicalId: 'different' },
      actor: 'human:alice',
      reason: 'r',
      aliasRecord: baseAlias,
      mergedAt,
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected not-ok');
    expect(result.error.code).toBe('ALIAS_CANONICAL_MISMATCH');
  });

  it('returns ALIAS_ALREADY_MERGED when reconciliationStatus is already confirmed-duplicate', () => {
    const result = buildAliasMergeUpdate({
      alias: { namespace: 'lib-auth-mirror', logicalId: 'auth-sdk-alias' },
      into: { namespace: 'lib-auth', logicalId: 'auth-sdk' },
      actor: 'human:alice',
      reason: 'r',
      aliasRecord: { ...baseAlias, payload: { ...baseAlias.payload, reconciliationStatus: 'confirmed-duplicate' } },
      mergedAt,
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected not-ok');
    expect(result.error.code).toBe('ALIAS_ALREADY_MERGED');
  });

  it('returns ALIAS_MERGE_INPUT_INCOMPLETE when one of the four inputs is empty', () => {
    const result = buildAliasMergeUpdate({
      alias: { namespace: 'lib-auth-mirror', logicalId: 'auth-sdk-alias' },
      into: { namespace: 'lib-auth', logicalId: 'auth-sdk' },
      actor: '',
      reason: 'r',
      aliasRecord: baseAlias,
      mergedAt,
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected not-ok');
    expect(result.error.code).toBe('ALIAS_MERGE_INPUT_INCOMPLETE');
  });

  it('preserves pre-existing metadata fields other than audit', () => {
    const result = buildAliasMergeUpdate({
      alias: { namespace: 'lib-auth-mirror', logicalId: 'auth-sdk-alias' },
      into: { namespace: 'lib-auth', logicalId: 'auth-sdk' },
      actor: 'human:alice',
      reason: 'r',
      aliasRecord: { ...baseAlias, metadata: { timestamp: '2026-09-11T00:00:00.000Z', custom: 'preserve-me', audit: { existing: 'preserve-me' } } },
      mergedAt,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.update.metadata.custom).toBe('preserve-me');
    expect(result.update.metadata.audit.existing).toBe('preserve-me');
  });
});