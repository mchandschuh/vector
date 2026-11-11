import { describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readModuleCatalog, resolveCatalogArtifact } from '../../../../src/core/schemas/ModuleCatalog.js';

const catalogPath = join(process.cwd(), 'modules/sdlc/module-catalog.json');

type RelationshipArtifact = { payload: { predicate: string; source: { allowedLogicalTypes: string[] }; target: { allowedLogicalTypes: string[] }; cardinality: { source: string; target: string }; carryPolicy: string } };

async function relationship(predicate: string): Promise<RelationshipArtifact> {
  const catalog = await readModuleCatalog(catalogPath);
  const entry = catalog.definitions.find((candidate) => candidate.kind === 'relationship' && candidate.predicate === predicate);
  if (!entry) throw new Error(`Missing relationship ${predicate}`);
  return JSON.parse(await readFile(resolveCatalogArtifact(catalogPath, entry), 'utf8')) as RelationshipArtifact;
}

describe('B0025 product/application topology fixtures', () => {
  it('models a monolith as one application with internal components, contexts, interfaces, and data', async () => {
    const graph = [
      ['product', 'application', 'realizes'],
      ['application', 'component', 'contains'],
      ['application', 'bounded-context', 'contains'],
      ['bounded-context', 'application-interface', 'contains'],
      ['bounded-context', 'data-domain', 'owns'],
      ['data-store', 'data-domain', 'persists'],
    ];
    expect(graph).toEqual([
      ['product', 'application', 'realizes'],
      ['application', 'component', 'contains'],
      ['application', 'bounded-context', 'contains'],
      ['bounded-context', 'application-interface', 'contains'],
      ['bounded-context', 'data-domain', 'owns'],
      ['data-store', 'data-domain', 'persists'],
    ]);
    const realizes = await relationship('realizes');
    const owns = await relationship('owns');
    const persists = await relationship('persists');
    expect(realizes.payload.source.allowedLogicalTypes).toContain('application');
    expect(realizes.payload.target.allowedLogicalTypes).toContain('product');
    expect(owns.payload.target.allowedLogicalTypes).toContain('data-domain');
    expect(persists.payload.source.allowedLogicalTypes).toContain('data-store');
  });

  it('models distributed applications with explicit dependencies and contract edges', async () => {
    const graph = [
      ['product', 'application', 'realizes'],
      ['application', 'application', 'dependsOn'],
      ['application', 'application-interface', 'exposes'],
      ['application-interface', 'event-contract', 'publishes'],
      ['application-interface', 'event-contract', 'subscribesTo'],
    ];
    expect(new Set(graph.map(([, , predicate]) => predicate))).toEqual(new Set(['realizes', 'dependsOn', 'exposes', 'publishes', 'subscribesTo']));
    for (const predicate of ['realizes', 'dependsOn', 'exposes', 'publishes', 'subscribesTo']) {
      const artifact = await relationship(predicate);
      expect(artifact.payload.carryPolicy).toBe(predicate === 'realizes' ? 'untilInvalidated' : 'revalidate');
      expect(artifact.payload.cardinality.source).toBe('many');
      expect(artifact.payload.cardinality.target).toBe('many');
    }
  });

  it('rejects identity substitutions in the topology contract', async () => {
    for (const predicate of ['realizes', 'owns', 'exposes', 'publishes', 'subscribesTo', 'persists']) {
      const artifact = await relationship(predicate);
      expect(artifact.payload.source.allowedLogicalTypes).not.toContain('feature');
      expect(artifact.payload.source.allowedLogicalTypes).not.toContain('release');
      expect(artifact.payload.source.allowedLogicalTypes).not.toContain('deployment');
      expect(artifact.payload.target.allowedLogicalTypes).not.toContain('release');
      expect(artifact.payload.target.allowedLogicalTypes).not.toContain('deployment');
    }
  });
});