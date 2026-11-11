import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getInstallableDefinitions, readModuleCatalog, resolveCatalogArtifact } from '../../../../src/core/schemas/ModuleCatalog.js';
import { validateRelationshipTypeDefinition, type RelationshipTypeDefinition } from '../../../../src/core/relationships/relationshipDefinition.js';

const modulesRoot = join(process.cwd(), 'modules');
const sdlcRoot = join(modulesRoot, 'sdlc');
const enabledPredicates = ['addresses', 'constrains', 'contains', 'decomposes', 'dependsOn', 'exposes', 'implements', 'owns', 'persists', 'publishes', 'realizes', 'references', 'requires', 'subscribesTo', 'validates'] as const;
const assertedPredicates = ['executes', 'executedAgainst', 'produces', 'supports', 'contradicts', 'evidencedBy', 'reviewOf', 'committedIn', 'derivedFrom', 'invalidatedBy', 'justifiedBy', 'supersedes'] as const;
const clarificationPredicates = ['clarifies', 'resolvedBy'] as const;

interface RelationshipArtifact {
  artifactKind: string;
  logicalId: string;
  logicalType: string;
  moduleId: string;
  title: string;
  content: string;
  payload: Record<string, unknown>;
  metadata: { definitionVersion: number };
}

describe('SDLC installable relationship-definition artifacts', () => {
    it('selects exactly the fifteen module-owned direct policy records as installation inputs', async () => {
    const catalogFile = join(sdlcRoot, 'module-catalog.json');
    const catalog = await readModuleCatalog(catalogFile);
    const entries = getInstallableDefinitions(catalog)
      .filter((entry) => entry.kind === 'relationship' && entry.installStatus === 'phase-1-enabled');

    expect(entries.map((entry) => entry.predicate).sort()).toEqual([...enabledPredicates].sort());
    for (const entry of entries) {
      const artifact = JSON.parse(await readFile(resolveCatalogArtifact(catalogFile, entry), 'utf8')) as RelationshipArtifact;
      const definition: RelationshipTypeDefinition = {
        logicalId: artifact.logicalId,
        ownerModuleId: artifact.moduleId,
        ownerModuleVersion: catalog.catalogVersion,
        ...artifact.payload,
      } as RelationshipTypeDefinition;

      expect(artifact).toMatchObject({
        artifactKind: 'relationship-type-definition',
        logicalType: 'relationship-type-definition',
        moduleId: 'sdlc',
        logicalId: `relationship_definition_sdlc_${entry.predicate!.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`)}`,
        payload: { predicate: entry.predicate, category: 'logical', storageMode: 'direct' },
      });
      expect(artifact.title.trim()).not.toBe('');
      expect(artifact.content.trim()).not.toBe('');
      expect(artifact.metadata.definitionVersion).toBeGreaterThan(0);
      expect(artifact.payload).not.toHaveProperty('examples');
      expect(validateRelationshipTypeDefinition(definition)).toEqual([]);
    }
  });

  it('keeps the generic default exclusively core-owned while SDLC policies remain named artifacts', async () => {
    const sdlcCatalogFile = join(sdlcRoot, 'module-catalog.json');
    const sdlcCatalog = await readModuleCatalog(sdlcCatalogFile);
    const sdlcRelationships = sdlcCatalog.definitions.filter((entry) => entry.kind === 'relationship');
    expect(sdlcRelationships.some((entry) => entry.predicate === undefined)).toBe(false);

    const coreCatalogFile = join(modulesRoot, 'core', 'module-catalog.json');
    const coreCatalog = await readModuleCatalog(coreCatalogFile);
    const defaultEntry = coreCatalog.definitions.find((entry) => entry.artifact.endsWith('core-relationship-default.definition.json'));
    expect(defaultEntry).toMatchObject({ kind: 'relationship', installStatus: 'core-bootstrap' });
    expect(defaultEntry).not.toHaveProperty('predicate');
    const coreDefault = JSON.parse(await readFile(resolveCatalogArtifact(coreCatalogFile, defaultEntry!), 'utf8')) as RelationshipArtifact;
    expect(coreDefault).toMatchObject({ moduleId: 'core', logicalId: 'relationship_definition_core_default', payload: { isDefault: true } });
  });

  it('declares exact product requirement decomposition without widening product work-item edges', async () => {
    const catalogFile = join(sdlcRoot, 'module-catalog.json');
    const catalog = await readModuleCatalog(catalogFile);
    const entry = catalog.definitions.find((candidate) => candidate.kind === 'relationship' && candidate.predicate === 'decomposes');
    const artifact = JSON.parse(await readFile(resolveCatalogArtifact(catalogFile, entry!), 'utf8')) as RelationshipArtifact;
    expect(artifact.payload.source).toMatchObject({ allowedLogicalTypes: expect.arrayContaining(['product']) });
    expect(artifact.payload.allowedEndpointPairs).toEqual(expect.arrayContaining([
      { sourceLogicalType: 'product', targetLogicalType: 'requirement' },
    ]));
    expect(artifact.payload.allowedEndpointPairs).not.toEqual(expect.arrayContaining([
      { sourceLogicalType: 'product', targetLogicalType: 'work-item' },
    ]));
  });

  it('keeps contains planning-issue endpoint and carry-policy ownership explicit', async () => {
    const catalogFile = join(sdlcRoot, 'module-catalog.json');
    const catalog = await readModuleCatalog(catalogFile);
    const entry = catalog.definitions.find((candidate) => candidate.kind === 'relationship' && candidate.predicate === 'contains');
    const artifact = JSON.parse(await readFile(resolveCatalogArtifact(catalogFile, entry!), 'utf8')) as RelationshipArtifact;
    expect(artifact.payload).toMatchObject({
      predicate: 'contains',
      source: { allowedLogicalTypes: expect.arrayContaining(['feature']) },
      target: { allowedLogicalTypes: expect.arrayContaining(['planning-issue']) },
      cardinality: { source: 'many', target: 'many' },
      acyclic: false,
      carryPolicy: 'untilInvalidated',
    });
    expect(artifact.payload.source).toMatchObject({ allowedLogicalTypes: expect.arrayContaining(['product', 'application', 'bounded-context']) });
    expect(artifact.payload.target).toMatchObject({ allowedLogicalTypes: expect.arrayContaining(['bounded-context', 'application-interface']) });
    expect(artifact.payload.target.allowedLogicalTypes).not.toEqual(expect.arrayContaining(['release', 'deployment']));
  });

  it('defines application realization and dependency endpoints without release/deployment identity widening', async () => {
    const catalogFile = join(sdlcRoot, 'module-catalog.json');
    const catalog = await readModuleCatalog(catalogFile);
    const readDefinition = async (predicate: string) => {
      const entry = catalog.definitions.find((candidate) => candidate.kind === 'relationship' && candidate.predicate === predicate);
      return JSON.parse(await readFile(resolveCatalogArtifact(catalogFile, entry!), 'utf8')) as RelationshipArtifact;
    };
    const realizes = await readDefinition('realizes');
    expect(realizes.payload).toMatchObject({
      predicate: 'realizes',
      inversePredicate: 'realizedBy',
      source: { allowedLogicalTypes: ['application'] },
      target: { allowedLogicalTypes: ['product'] },
      cardinality: { source: 'many', target: 'many' },
      storageMode: 'direct',
      crossNamespace: 'inherit',
      carryPolicy: 'untilInvalidated',
    });
    const dependsOn = await readDefinition('dependsOn');
    expect(dependsOn.payload.source).toMatchObject({ allowedLogicalTypes: expect.arrayContaining(['application']) });
    expect(dependsOn.payload.target).toMatchObject({ allowedLogicalTypes: expect.arrayContaining(['application']) });
    expect(dependsOn.payload.source.allowedLogicalTypes).not.toEqual(expect.arrayContaining(['release', 'deployment']));
    expect(dependsOn.payload.target.allowedLogicalTypes).not.toEqual(expect.arrayContaining(['release', 'deployment']));
  });

  it('defines ownership, interface, contract, and persistence endpoint boundaries without runtime-authority widening', async () => {
    const catalogFile = join(sdlcRoot, 'module-catalog.json');
    const catalog = await readModuleCatalog(catalogFile);
    const readDefinition = async (predicate: string) => {
      const entry = catalog.definitions.find((candidate) => candidate.kind === 'relationship' && candidate.predicate === predicate);
      return JSON.parse(await readFile(resolveCatalogArtifact(catalogFile, entry!), 'utf8')) as RelationshipArtifact;
    };
    const expected: Record<string, { source: string[]; target: string[]; inverse: string; targetCardinality: string }> = {
      owns: { source: ['application', 'bounded-context'], target: ['bounded-context', 'data-domain'], inverse: 'ownedBy', targetCardinality: 'one' },
      exposes: { source: ['application'], target: ['application-interface'], inverse: 'exposedBy', targetCardinality: 'many' },
      publishes: { source: ['application-interface'], target: ['event-contract'], inverse: 'publishedBy', targetCardinality: 'many' },
      subscribesTo: { source: ['application-interface'], target: ['event-contract'], inverse: 'subscribedBy', targetCardinality: 'many' },
      persists: { source: ['data-store'], target: ['data-domain'], inverse: 'persistedIn', targetCardinality: 'many' },
    };
    for (const [predicate, contract] of Object.entries(expected)) {
      const artifact = await readDefinition(predicate);
      expect(artifact.payload).toMatchObject({
        predicate,
        inversePredicate: contract.inverse,
        source: { allowedLogicalTypes: contract.source },
        target: { allowedLogicalTypes: contract.target },
        cardinality: { source: 'many', target: contract.targetCardinality },
        storageMode: 'direct',
        crossNamespace: 'inherit',
        carryPolicy: 'revalidate',
      });
      expect(artifact.payload.source.allowedLogicalTypes).not.toEqual(expect.arrayContaining(['product', 'release', 'deployment']));
      expect(artifact.payload.target.allowedLogicalTypes).not.toEqual(expect.arrayContaining(['product', 'release', 'deployment']));
    }
  });

  it('keeps release and deployment out of application identity and B0025 relationship endpoints', async () => {
    const catalogFile = join(sdlcRoot, 'module-catalog.json');
    const catalog = await readModuleCatalog(catalogFile);
    const reservedRecords = catalog.definitions.filter((entry) => entry.kind === 'record' && ['release', 'deployment'].includes(entry.logicalType ?? ''));
    expect(reservedRecords).toEqual(expect.arrayContaining([
      expect.objectContaining({ logicalType: 'release', installStatus: 'future-reserved' }),
      expect.objectContaining({ logicalType: 'deployment', installStatus: 'future-reserved' }),
    ]));
    const b0025Predicates = ['realizes', 'owns', 'exposes', 'publishes', 'subscribesTo', 'persists'];
    for (const entry of catalog.definitions.filter((candidate) => candidate.kind === 'relationship' && b0025Predicates.includes(candidate.predicate ?? ''))) {
      const artifact = JSON.parse(await readFile(resolveCatalogArtifact(catalogFile, entry), 'utf8')) as RelationshipArtifact;
      expect(artifact.payload.source.allowedLogicalTypes ?? []).not.toEqual(expect.arrayContaining(['release', 'deployment']));
      expect(artifact.payload.target.allowedLogicalTypes ?? []).not.toEqual(expect.arrayContaining(['release', 'deployment']));
    }
  });

  it('selects Phase 2 asserted evidence policies and direct clarification policies only after contract completion', async () => {
    const catalogFile = join(sdlcRoot, 'module-catalog.json');
    const catalog = await readModuleCatalog(catalogFile);
    const policies = catalog.definitions.filter((entry) => entry.kind === 'relationship' && [...assertedPredicates, ...clarificationPredicates, 'modifies'].includes(entry.predicate as never));
    expect(policies.map((entry) => entry.predicate).sort()).toEqual([...assertedPredicates, ...clarificationPredicates, 'modifies'].sort());

    for (const entry of policies) {
      const artifact = JSON.parse(await readFile(resolveCatalogArtifact(catalogFile, entry), 'utf8')) as RelationshipArtifact;
      const definition = { logicalId: artifact.logicalId, ownerModuleId: artifact.moduleId, ownerModuleVersion: catalog.catalogVersion, ...artifact.payload } as RelationshipTypeDefinition;
      expect(validateRelationshipTypeDefinition(definition)).toEqual([]);
      expect(entry.installStatus).toBe('phase-2-enabled');
      if (assertedPredicates.includes(entry.predicate as typeof assertedPredicates[number])) {
        expect(artifact.payload).toMatchObject({ predicate: entry.predicate, storageMode: 'asserted', carryPolicy: 'never' });
      } else {
        expect(artifact.payload).toMatchObject({ predicate: entry.predicate, storageMode: 'direct', carryPolicy: 'revalidate' });
      }
    }
  });

  it('admits planning artifacts as reviewOf targets without changing review authority', async () => {
    const catalogFile = join(sdlcRoot, 'module-catalog.json');
    const catalog = await readModuleCatalog(catalogFile);
    const entry = catalog.definitions.find((candidate) => candidate.kind === 'relationship' && candidate.predicate === 'reviewOf');
    const artifact = JSON.parse(await readFile(resolveCatalogArtifact(catalogFile, entry!), 'utf8')) as RelationshipArtifact;
    expect(artifact.payload.target.allowedLogicalTypes).toEqual(expect.arrayContaining(['product', 'feature', 'requirement', 'design-spec', 'planned-commit', 'test-case', 'work-item', 'code-artifact', 'change-request', 'code-snapshot']));
    expect(artifact.payload.storageMode).toBe('asserted');
    expect(artifact.payload.carryPolicy).toBe('never');
  });
});
it('declares the reconciled Phase 03 carry-policy families as data only', async () => {
  const catalogFile = join(sdlcRoot, 'module-catalog.json'); const catalog = await readModuleCatalog(catalogFile);
  const expected: Record<string, string> = { contains: 'untilInvalidated', decomposes: 'untilInvalidated', references: 'untilInvalidated', tracks: 'untilInvalidated', addresses: 'revalidate', clarifies: 'revalidate', claimsToFulfill: 'revalidate', constrains: 'revalidate', dependsOn: 'revalidate', implements: 'revalidate', modifies: 'revalidate', requires: 'revalidate', resolvedBy: 'revalidate', validates: 'revalidate', similarTo: 'recompute', supports: 'never', executes: 'never', executedAgainst: 'never', reviewOf: 'never', evidencedBy: 'never' };
  for (const entry of catalog.definitions.filter((item) => item.kind === 'relationship' && expected[item.predicate ?? ''])) { const artifact = JSON.parse(await readFile(resolveCatalogArtifact(catalogFile, entry), 'utf8')) as RelationshipArtifact; expect(artifact.payload.carryPolicy).toBe(expected[entry.predicate!]); }
});
