/**
 * Unit tests for the DefaultIdGenerator.
 */

import { describe, it, expect } from 'vitest';
import { DefaultIdGenerator } from '../../../src/core/ids/DefaultIdGenerator.js';

describe('DefaultIdGenerator', () => {
  const gen = new DefaultIdGenerator();

  // Pre-compiled regexes for clarity in assertions.
  const ALPHANUMERIC_ONLY = /^[0-9A-Za-z]+$/;
  const BASE62_SLUG = /^[0-9A-Za-z]{22}$/;
  const RECORD_PREFIX = /^rec_/;
  const LOGICAL_PREFIX = /^log_/;
  const RELATIONSHIP_PREFIX = /^rel_/;
  const NAMESPACE_PREFIX = /^ns_/;

  it('generate() produces 22-char base62 slugs with no special characters', () => {
    for (let i = 0; i < 100; i++) {
      const id = gen.generate();
      expect(id).toMatch(BASE62_SLUG);
    }
  });

  it('generate() prepends a prefix if provided', () => {
    const id = gen.generate('pre_');
    expect(id).toMatch(/^pre_[0-9A-Za-z]{22}$/);
  });

  it('generateRecordId() returns a prefixed slug matching the expected format', () => {
    for (let i = 0; i < 100; i++) {
      const id = gen.generateRecordId();
      expect(id).toMatch(RECORD_PREFIX);
      // Body (after prefix) should be exactly 22 alphanumeric chars.
      expect(id.slice(4)).toMatch(BASE62_SLUG);
      expect(id.slice(4)).toMatch(ALPHANUMERIC_ONLY);
    }
  });

  it('generateLogicalId() returns a prefixed slug matching the expected format', () => {
    for (let i = 0; i < 100; i++) {
      const id = gen.generateLogicalId();
      expect(id).toMatch(LOGICAL_PREFIX);
      expect(id.slice(4)).toMatch(BASE62_SLUG);
      expect(id.slice(4)).toMatch(ALPHANUMERIC_ONLY);
    }
  });

  it('generateRelationshipId() returns a prefixed slug matching the expected format', () => {
    for (let i = 0; i < 100; i++) {
      const id = gen.generateRelationshipId();
      expect(id).toMatch(RELATIONSHIP_PREFIX);
      expect(id.slice(4)).toMatch(BASE62_SLUG);
      expect(id.slice(4)).toMatch(ALPHANUMERIC_ONLY);
    }
  });

  it('generateNamespaceId() returns a prefixed slug matching the expected format', () => {
    for (let i = 0; i < 100; i++) {
      const id = gen.generateNamespaceId();
      expect(id).toMatch(NAMESPACE_PREFIX);
      expect(id.slice(3)).toMatch(BASE62_SLUG);
      expect(id.slice(3)).toMatch(ALPHANUMERIC_ONLY);
    }
  });

  it('generates unique IDs (no collisions in a large batch)', () => {
    const ids = new Set<string>();
    const BATCH_SIZE = 10_000;

    for (let i = 0; i < BATCH_SIZE; i++) {
      ids.add(gen.generate());
    }

    // If all IDs are unique, the set size equals the batch size.
    expect(ids.size).toBe(BATCH_SIZE);
  });

  it('each generate* method produces unique IDs independently', () => {
    const recordIds = new Set<string>();
    const logicalIds = new Set<string>();
    const relIds = new Set<string>();
    const nsIds = new Set<string>();

    for (let i = 0; i < 1000; i++) {
      recordIds.add(gen.generateRecordId());
      logicalIds.add(gen.generateLogicalId());
      relIds.add(gen.generateRelationshipId());
      nsIds.add(gen.generateNamespaceId());
    }

    expect(recordIds.size).toBe(1000);
    expect(logicalIds.size).toBe(1000);
    expect(relIds.size).toBe(1000);
    expect(nsIds.size).toBe(1000);
  });
});