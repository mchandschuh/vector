import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = resolve(import.meta.dirname, '../../..');

async function source(path: string): Promise<string> {
  return readFile(resolve(root, path), 'utf8');
}

describe('public versus internal transaction API boundary', () => {
  it('documents the normative façade, transaction, and module restrictions', async () => {
    const interfaces = await source('.docs/workflows/sdlc/phases/01/interfaces.md');

    expect(interfaces).toContain('### Public façade and internal transaction boundary');
    expect(interfaces).toContain('Never opens or receives a database transaction.');
    expect(interfaces).toContain('Never opens a transaction and never mutates state.');
    expect(interfaces).toContain('must never import `postgresRepositories`');
  });

  it('marks transaction-scoped capabilities and cross-service helpers internal', async () => {
    const [storage, relationships, definitions] = await Promise.all([
      source('src/core/contracts/StorageProvider.ts'),
      source('src/core/storage/RelationshipService.ts'),
      source('src/core/relationships/relationshipDefinitionService.ts'),
    ]);

    expect(storage).toMatch(/@internal\s+\*\/\s+export interface StorageProviderTx/);
    expect(relationships).toMatch(/@internal\s+\*\/\s+async createInTransaction/);
    expect(relationships).toMatch(/@internal\s+\*\/\s+async createSystemRelationshipInTransaction/);
    expect(definitions).toMatch(/@internal\s+\*\/\s+async installInTransaction/);
  });
});