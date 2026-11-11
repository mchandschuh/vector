import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SchemaValidator } from '../../../../src/core/schemas/SchemaValidator.js';
import { readModuleCatalog, resolveCatalogArtifact } from '../../../../src/core/schemas/ModuleCatalog.js';
import { validateRelationshipTypeDefinition, type RelationshipTypeDefinition } from '../../../../src/core/relationships/relationshipDefinition.js';

const modulesRoot = join(process.cwd(), 'modules');
const sdlcRoot = join(modulesRoot, 'sdlc');
const timestamp = '2026-07-31T12:00:00Z';

interface RecordArtifact {
  artifactKind: string;
  logicalId: string;
  logicalType: string;
  moduleId: string;
  title: string;
  content: string;
  payload: { targetLogicalType: string; jsonSchema: Record<string, unknown> };
  metadata: { definitionVersion: number };
}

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

const document = (payload: Record<string, unknown>) => ({ title: 'Contract fixture', content: 'A complete document that exercises the embedded SDLC record contract.', payload, metadata: { timestamp } });

describe('SDLC Phase 04 record definition artifact', () => {
  it('materializes and validates the repository-alias record contract', async () => {
    const catalogFile = join(sdlcRoot, 'module-catalog.json');
    const catalog = await readModuleCatalog(catalogFile);
    const entry = catalog.definitions.find((candidate) => candidate.kind === 'record' && candidate.logicalType === 'repository-alias');
    expect(entry).toMatchObject({ installStatus: 'future-reserved' });

    const commonTypes = JSON.parse(await readFile(join(modulesRoot, 'core/schemas/common-types/core-common-types.schema.json'), 'utf8')) as Record<string, unknown>;
    const validator = new SchemaValidator({ trustedSchemas: [commonTypes] });
    const artifact = JSON.parse(await readFile(resolveCatalogArtifact(catalogFile, entry!), 'utf8')) as RecordArtifact;

    expect(artifact).toMatchObject({ artifactKind: 'record-schema-definition', logicalType: 'schema', moduleId: 'sdlc', logicalId: 'schema_sdlc_repository_alias', payload: { targetLogicalType: 'repository-alias' } });
    expect(artifact.title.trim()).not.toBe('');
    expect(artifact.content.trim()).not.toBe('');
    expect(artifact.metadata.definitionVersion).toBeGreaterThan(0);

    validator.assertCompilable(artifact.payload.jsonSchema);
    const validPayload = { canonicalCandidate: { namespace: 'default', logicalId: 'repository.vector' }, reconciliationStatus: 'unreviewed' };
    expect(validator.validate(artifact.payload.jsonSchema, document(validPayload)).valid).toBe(true);
    expect(validator.validate(artifact.payload.jsonSchema, document({})).valid).toBe(false);
    expect(validator.validate(artifact.payload.jsonSchema, document({ ...validPayload, reconciliationStatus: 'not-a-status' })).valid).toBe(false);
  });
});

describe('SDLC Phase 04 cross-namespace relationship definition artifacts', () => {
  const crossNamespacePredicates = ['builtAs', 'compatibleWith', 'providedBy', 'consumes', 'releaseContains'] as const;

  it('declares each new predicate as future-reserved with an explicit allow cross-namespace posture', async () => {
    const catalogFile = join(sdlcRoot, 'module-catalog.json');
    const catalog = await readModuleCatalog(catalogFile);

    for (const predicate of crossNamespacePredicates) {
      const entry = catalog.definitions.find((candidate) => candidate.kind === 'relationship' && candidate.predicate === predicate);
      expect(entry, `expected a catalog entry for ${predicate}`).toMatchObject({ installStatus: 'future-reserved' });

      const artifact = JSON.parse(await readFile(resolveCatalogArtifact(catalogFile, entry!), 'utf8')) as RelationshipArtifact;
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
        payload: { predicate, crossNamespace: 'allow' },
      });
      expect(artifact.title.trim()).not.toBe('');
      expect(artifact.content.trim()).not.toBe('');
      expect(artifact.metadata.definitionVersion).toBeGreaterThan(0);
      expect(validateRelationshipTypeDefinition(definition)).toEqual([]);
    }
  });

  it('keeps builtAs and releaseContains asserted-and-never-carried, matching other Phase 04 evidentiary release predicates', async () => {
    const catalogFile = join(sdlcRoot, 'module-catalog.json');
    const catalog = await readModuleCatalog(catalogFile);
    for (const predicate of ['builtAs', 'releaseContains'] as const) {
      const entry = catalog.definitions.find((candidate) => candidate.kind === 'relationship' && candidate.predicate === predicate)!;
      const artifact = JSON.parse(await readFile(resolveCatalogArtifact(catalogFile, entry), 'utf8')) as RelationshipArtifact;
      expect(artifact.payload).toMatchObject({ storageMode: 'asserted', carryPolicy: 'never' });
    }
  });

  it('keeps compatibleWith, providedBy, and consumes direct-and-revalidated, matching other Phase 04 dependency predicates', async () => {
    const catalogFile = join(sdlcRoot, 'module-catalog.json');
    const catalog = await readModuleCatalog(catalogFile);
    for (const predicate of ['compatibleWith', 'providedBy', 'consumes'] as const) {
      const entry = catalog.definitions.find((candidate) => candidate.kind === 'relationship' && candidate.predicate === predicate)!;
      const artifact = JSON.parse(await readFile(resolveCatalogArtifact(catalogFile, entry), 'utf8')) as RelationshipArtifact;
      expect(artifact.payload).toMatchObject({ storageMode: 'direct', carryPolicy: 'revalidate' });
    }
  });
});
