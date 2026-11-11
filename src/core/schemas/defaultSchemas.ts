import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { isRelationshipCategory, isRelationshipStorageMode, type RelationshipTypeDefinition } from '../relationships/relationshipDefinition.js';
import { readModuleCatalog, resolveCatalogArtifact, type ModuleCatalogEntry } from './ModuleCatalog.js';
import type { RegisterSchemaInput } from './SchemaService.js';

/** Namespace containing schemas shared by all namespaces unless locally overridden. */
export const DEFAULT_SCHEMA_NAMESPACE = 'default';
export const CORE_MODULE_ID = 'core';
export const CORE_MODULE_CATALOG_RELATIVE_PATH = 'modules/core/module-catalog.json';

/** Stable definition for a protected core record schema installed by vector init. */
export interface DefaultSchemaDefinition {
  readonly logicalId: string;
  readonly targetLogicalType: string;
  readonly title: string;
  readonly summary: string;
  readonly content: string;
  readonly jsonSchema: Record<string, unknown>;
  readonly embedding?: RegisterSchemaInput['embedding'];
  readonly metadata: Record<string, unknown>;
}

export interface CoreBootstrapContributions {
  readonly schemas: readonly DefaultSchemaDefinition[];
  readonly relationshipDefinitions: readonly RelationshipTypeDefinition[];
}

interface DefinitionArtifact {
  readonly artifactKind: 'record-schema-definition' | 'relationship-type-definition';
  readonly logicalId: string;
  readonly logicalType: string;
  readonly moduleId: string;
  readonly title: string;
  readonly summary?: string;
  readonly content: string;
  readonly payload: Record<string, unknown>;
  readonly metadata: Record<string, unknown>;
}

/** Loads application-owned core bootstrap assets selected only by the fixed core catalog. */
export async function loadCoreBootstrapContributions(applicationRoot = process.cwd()): Promise<CoreBootstrapContributions> {
  const catalogFile = resolve(applicationRoot, CORE_MODULE_CATALOG_RELATIVE_PATH);
  const catalog = await readModuleCatalog(catalogFile);
  if (catalog.moduleId !== CORE_MODULE_ID) throw new Error(`Expected protected core catalog at ${catalogFile}.`);
  const entries = catalog.definitions.filter((entry) => entry.installStatus === 'core-bootstrap');
  const artifacts = await Promise.all(entries.map(async (entry) => ({ entry, artifact: await readArtifact(resolveCatalogArtifact(catalogFile, entry)) })));
  return {
    schemas: artifacts.filter(({ entry }) => entry.kind === 'record').map(({ entry, artifact }) => toSchemaDefinition(entry, artifact)),
    relationshipDefinitions: artifacts.filter(({ entry }) => entry.kind === 'relationship').map(({ artifact }) => toRelationshipDefinition(artifact)),
  };
}

async function readArtifact(file: string): Promise<DefinitionArtifact> {
  const artifact = JSON.parse(await readFile(file, 'utf8')) as DefinitionArtifact;
  if (artifact.moduleId !== CORE_MODULE_ID || !artifact.logicalId || !artifact.payload) throw new Error(`Invalid protected core definition artifact: ${file}`);
  return artifact;
}

function toSchemaDefinition(entry: ModuleCatalogEntry, artifact: DefinitionArtifact): DefaultSchemaDefinition {
  const targetLogicalType = artifact.payload.targetLogicalType;
  const jsonSchema = artifact.payload.jsonSchema;
  if (artifact.artifactKind !== 'record-schema-definition' || artifact.logicalType !== 'schema' || typeof targetLogicalType !== 'string' || targetLogicalType !== entry.logicalType || !jsonSchema || typeof jsonSchema !== 'object' || Array.isArray(jsonSchema)) throw new Error(`Invalid protected core schema artifact: ${artifact.logicalId}`);
  return { logicalId: artifact.logicalId, targetLogicalType, title: artifact.title, summary: artifact.summary ?? '', content: artifact.content, jsonSchema: jsonSchema as Record<string, unknown>, metadata: { ...artifact.metadata, managedBy: 'core-bootstrap' } };
}

function toRelationshipDefinition(artifact: DefinitionArtifact): RelationshipTypeDefinition {
  const { category, semanticFamily, storageMode } = artifact.payload;
  if (artifact.artifactKind !== 'relationship-type-definition' || artifact.logicalType !== 'relationship-type-definition' || artifact.payload.isDefault !== true || !isRelationshipCategory(category) || (semanticFamily !== undefined && typeof semanticFamily !== 'string') || (storageMode !== undefined && !isRelationshipStorageMode(storageMode))) throw new Error(`Invalid protected core relationship artifact: ${artifact.logicalId}`);
  return { logicalId: artifact.logicalId, isDefault: true, category, semanticFamily: semanticFamily as string | undefined, storageMode: storageMode as RelationshipTypeDefinition['storageMode'], ownerModuleId: CORE_MODULE_ID, ownerModuleVersion: '1.0.0' };
}
