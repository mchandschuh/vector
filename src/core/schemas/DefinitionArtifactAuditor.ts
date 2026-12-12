import type { Dirent } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { SchemaValidator, type SchemaValidationIssue } from './SchemaValidator.js';
import { moduleIdForDirectory } from '../modules/moduleLocations.js';
import { moduleInstallStatuses, readModuleCatalog, resolveCatalogArtifact, type ModuleInstallStatus } from './ModuleCatalog.js';

export interface DefinitionArtifactAuditIssue {
  file: string;
  code: string;
  message: string;
  details?: SchemaValidationIssue[];
}

export interface DefinitionArtifactAuditReport {
  valid: boolean;
  moduleCount: number;
  recordDefinitionCount: number;
  relationshipDefinitionCount: number;
  installStatusCounts: Record<ModuleInstallStatus, number>;
  issues: DefinitionArtifactAuditIssue[];
}

interface DefinitionArtifact {
  artifactKind: 'record-schema-definition' | 'relationship-type-definition';
  logicalId: string;
  logicalType: string;
  moduleId: string;
  title: string;
  summary?: string;
  content: string;
  payload: Record<string, unknown>;
  metadata: Record<string, unknown>;
}

/**
 * Validates static module definition artifacts before a module installer is allowed
 * to open a persistence transaction. It deliberately uses SchemaValidator, so the
 * audit and production installation share JSON Schema dialect and error semantics.
 */
export class DefinitionArtifactAuditor {
  constructor(private readonly validator: SchemaValidator = new SchemaValidator()) {}

  /** Audits every module directory under one root; the core module must be the `core` subdirectory. */
  async auditModuleRoot(modulesRoot: string): Promise<DefinitionArtifactAuditReport> {
    const moduleRoots = (await readdir(modulesRoot, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => join(modulesRoot, entry.name));
    return this.auditModules({ coreRoot: join(modulesRoot, 'core'), moduleRoots, displayRoot: modulesRoot });
  }

  /**
   * Audits the core module and the given module directories. Each directory is
   * named for its module id, either `<moduleId>` or `vector-module-<moduleId>`.
   * The core root is always audited, whether or not it is listed again.
   */
  async auditModules(options: { readonly coreRoot: string; readonly moduleRoots: readonly string[]; readonly displayRoot?: string }): Promise<DefinitionArtifactAuditReport> {
    const issues: DefinitionArtifactAuditIssue[] = [];
    const coreRoot = resolve(options.coreRoot);
    const logicalIds = new Map<string, string>();
    let recordDefinitionCount = 0;
    let relationshipDefinitionCount = 0;
    let moduleCount = 0;
    const installStatusCounts = Object.fromEntries(moduleInstallStatuses.map((status) => [status, 0])) as Record<ModuleInstallStatus, number>;

    const moduleEntries = [...new Set([coreRoot, ...options.moduleRoots.map((root) => resolve(root))])]
      .map((root) => ({ root, name: moduleIdForDirectory(root) }))
      .sort((left, right) => left.name.localeCompare(right.name) || left.root.localeCompare(right.root));

    const coreDefinitionDirectory = join(coreRoot, 'schemas', 'definitions');
    const coreRecordDefinitionDirectory = join(coreDefinitionDirectory, 'records');
    const commonTypesSchema = await this.readJson(join(coreRoot, 'schemas', 'common-types', 'core-common-types.schema.json'), issues);
    let commonTypesUsable = false;
    if (commonTypesSchema) {
      try {
        this.validator.addTrustedSchema(commonTypesSchema);
        this.validator.assertCompilable(commonTypesSchema);
        this.validateSchemaDescriptions(commonTypesSchema, 'core/schemas/common-types/core-common-types.schema.json', issues);
        commonTypesUsable = true;
      }
      catch (error) { issues.push({ file: 'core/schemas/common-types/core-common-types.schema.json', code: 'COMMON_TYPES_NOT_COMPILABLE', message: error instanceof Error ? error.message : String(error) }); }
    }
    if (!commonTypesUsable) return { valid: false, moduleCount: moduleEntries.length, recordDefinitionCount, relationshipDefinitionCount, installStatusCounts, issues };
    const schemaDefinitionSchema = await this.readJson(join(coreRecordDefinitionDirectory, 'core-record-schema-definition.schema.json'), issues);
    const relationshipDefinitionSchema = await this.readJson(join(coreRecordDefinitionDirectory, 'core-record-relationship-type-definition.schema.json'), issues);
    await this.compileCoreSchemas(coreRecordDefinitionDirectory, issues);
    await this.validateCanonicalCoreRecordSchemas(coreRecordDefinitionDirectory, commonTypesSchema, issues);
    if (!schemaDefinitionSchema || !relationshipDefinitionSchema) {
      return { valid: false, moduleCount: moduleEntries.length, recordDefinitionCount, relationshipDefinitionCount, installStatusCounts, issues };
    }

    for (const moduleEntry of moduleEntries) {
      moduleCount++;
      const definitionsDirectory = join(moduleEntry.root, 'schemas', 'definitions');
      const displayRoot = options.displayRoot ? resolve(options.displayRoot) : dirname(moduleEntry.root);
      const files = await this.definitionFiles(definitionsDirectory, issues);
      const artifacts = new Map<string, DefinitionArtifact>();
      for (const file of files) {
        const artifact = await this.readJson(file, issues) as DefinitionArtifact | null;
        if (!artifact) continue;
        const displayFile = relative(displayRoot, file);
        artifacts.set(resolve(file), artifact);
        this.validateArtifactEnvelope(artifact, moduleEntry.name, displayFile, issues, logicalIds);
        if (artifact.artifactKind === 'record-schema-definition') {
          recordDefinitionCount++;
          this.validateRecordDefinition(artifact, schemaDefinitionSchema, displayFile, issues);
        } else if (artifact.artifactKind === 'relationship-type-definition') {
          relationshipDefinitionCount++;
          this.validateRelationshipDefinition(artifact, relationshipDefinitionSchema, displayFile, issues);
        } else {
          issues.push({ file: displayFile, code: 'UNKNOWN_ARTIFACT_KIND', message: 'artifactKind must be record-schema-definition or relationship-type-definition.' });
        }
      }
      await this.validateModuleCatalog(join(moduleEntry.root, 'module-catalog.json'), moduleEntry.name, artifacts, issues, installStatusCounts);
    }

    return { valid: issues.length === 0, moduleCount, recordDefinitionCount, relationshipDefinitionCount, installStatusCounts, issues };
  }

  private async definitionFiles(directory: string, issues: DefinitionArtifactAuditIssue[]): Promise<string[]> {
    try {
      const entries = await readdir(directory, { withFileTypes: true });
      const nested = await Promise.all(entries.map(async (entry) => entry.isDirectory()
        ? this.definitionFiles(join(directory, entry.name), issues)
        : entry.name.endsWith('.definition.json') ? [join(directory, entry.name)] : []));
      return nested.flat().sort();
    } catch (error) {
      issues.push({ file: directory, code: 'DEFINITION_DIRECTORY_UNREADABLE', message: error instanceof Error ? error.message : String(error) });
      return [];
    }
  }

  private async readJson(file: string, issues: DefinitionArtifactAuditIssue[]): Promise<Record<string, unknown> | null> {
    try {
      return JSON.parse(await readFile(file, 'utf8')) as Record<string, unknown>;
    } catch (error) {
      issues.push({ file, code: 'INVALID_JSON', message: error instanceof Error ? error.message : String(error) });
      return null;
    }
  }

  private async compileCoreSchemas(directory: string, issues: DefinitionArtifactAuditIssue[]): Promise<void> {
    let entries: Dirent<string>[];
    try {
      entries = await readdir(directory, { withFileTypes: true, encoding: 'utf8' });
    } catch (error) {
      issues.push({ file: directory, code: 'CORE_SCHEMA_DIRECTORY_UNREADABLE', message: error instanceof Error ? error.message : String(error) });
      return;
    }

    for (const entry of entries.filter((candidate) => candidate.isFile() && candidate.name.endsWith('.schema.json')).sort((left, right) => left.name.localeCompare(right.name))) {
      const file = join(directory, entry.name);
      const schema = await this.readJson(file, issues);
      if (!schema) continue;
      try { this.validator.assertCompilable(schema); }
      catch (error) { issues.push({ file, code: 'CORE_SCHEMA_NOT_COMPILABLE', message: error instanceof Error ? error.message : String(error) }); }
      this.validateSchemaDescriptions(schema, file, issues);
    }
  }

  private validateArtifactEnvelope(artifact: DefinitionArtifact, expectedModuleId: string, file: string, issues: DefinitionArtifactAuditIssue[], logicalIds: Map<string, string>): void {
    for (const key of ['artifactKind', 'logicalId', 'logicalType', 'moduleId', 'title', 'content', 'payload', 'metadata'] as const) {
      if (artifact[key] === undefined || artifact[key] === null || artifact[key] === '') issues.push({ file, code: 'MISSING_ARTIFACT_FIELD', message: `Missing required artifact field: ${key}.` });
    }
    if (artifact.moduleId !== expectedModuleId) issues.push({ file, code: 'MODULE_ID_MISMATCH', message: `moduleId ${JSON.stringify(artifact.moduleId)} does not match module root ${JSON.stringify(expectedModuleId)}.` });
    const existing = logicalIds.get(artifact.logicalId);
    if (existing) issues.push({ file, code: 'DUPLICATE_LOGICAL_ID', message: `logicalId ${JSON.stringify(artifact.logicalId)} is already defined by ${existing}.` });
    else if (artifact.logicalId) logicalIds.set(artifact.logicalId, file);
  }

  private validateRecordDefinition(artifact: DefinitionArtifact, schema: Record<string, unknown>, file: string, issues: DefinitionArtifactAuditIssue[]): void {
    if (artifact.logicalType !== 'schema') issues.push({ file, code: 'RECORD_DEFINITION_LOGICAL_TYPE', message: 'Record schema definitions must have logicalType "schema".' });
    const result = this.validator.validate(schema, this.materialize(artifact));
    if (!result.valid) issues.push({ file, code: 'INVALID_SCHEMA_DEFINITION', message: 'Artifact does not materialize to a valid schema record.', details: result.errors });
    const embedded = artifact.payload?.jsonSchema;
    if (!embedded || typeof embedded !== 'object' || Array.isArray(embedded)) issues.push({ file, code: 'MISSING_EMBEDDED_SCHEMA', message: 'Record definition payload.jsonSchema must be an object.' });
    else {
      try { this.validator.assertCompilable(embedded as Record<string, unknown>); }
      catch (error) { issues.push({ file, code: 'EMBEDDED_SCHEMA_NOT_COMPILABLE', message: error instanceof Error ? error.message : String(error) }); }
      this.validateExternalReferences(embedded as Record<string, unknown>, file, issues);
      this.validateSchemaDescriptions(embedded as Record<string, unknown>, file, issues);
    }
  }

  /** Module schemas may refer only to local fragments or the one verified common-types resource. */
  private validateExternalReferences(schema: Record<string, unknown>, file: string, issues: DefinitionArtifactAuditIssue[]): void {
    const commonTypesPrefix = 'vdb://schemas/core/common-types/1#/$defs/';
    const visit = (value: unknown, path: string): void => {
      if (Array.isArray(value)) { value.forEach((item, index) => visit(item, `${path}[${index}]`)); return; }
      if (!value || typeof value !== 'object') return;
      for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
        if (key === '$ref' && typeof child === 'string' && !child.startsWith('#') && !child.startsWith(commonTypesPrefix)) {
          issues.push({ file, code: 'UNTRUSTED_EXTERNAL_SCHEMA_REF', message: `Schema reference at ${path} must be a local fragment or a ${commonTypesPrefix} reference.` });
        }
        visit(child, `${path}.${key}`);
      }
    };
    visit(schema, '$');
  }

  /** The three prose-replacement schemas are editable only in their installable artifacts. */
  private async validateCanonicalCoreRecordSchemas(directory: string, commonTypesSchema: Record<string, unknown> | null, issues: DefinitionArtifactAuditIssue[]): Promise<void> {
    for (const type of ['module-installation', 'relationship-type-definition', 'relationship-assertion']) {
      const definitionFile = join(directory, `core-record-${type}.definition.json`);
      const extractFile = join(directory, `core-record-${type}.schema.json`);
      const definition = await this.readJson(definitionFile, issues) as DefinitionArtifact | null;
      const extract = await this.readJson(extractFile, issues);
      const schema = definition?.payload?.jsonSchema;
      if (!schema || typeof schema !== 'object' || Array.isArray(schema)) {
        issues.push({ file: definitionFile, code: 'CANONICAL_CORE_SCHEMA_MISSING', message: `Core ${type} definition must embed its canonical JSON Schema.` });
        continue;
      }
      const typedSchema = schema as Record<string, unknown>;
      for (const [key, expected] of [['$schema', 'https://json-schema.org/draft/2020-12/schema'], ['title', undefined], ['description', undefined]] as const) {
        if (expected === undefined ? typeof typedSchema[key] !== 'string' || !(typedSchema[key] as string).trim() : typedSchema[key] !== expected) issues.push({ file: definitionFile, code: 'INCOMPLETE_CORE_SCHEMA_METADATA', message: `Core ${type} schema requires ${key === '$schema' ? 'the Draft 2020-12 marker' : `a non-empty ${key}`}.` });
      }
      if (stableJson(typedSchema) !== stableJson(extract ?? {})) issues.push({ file: extractFile, code: 'CORE_SCHEMA_EXTRACT_STALE', message: `Core ${type} extract must be generated from ${basename(definitionFile)}.` });
      if (commonTypesSchema && typeof commonTypesSchema.$id === 'string') {
        const exampleValidator = new SchemaValidator({ trustedSchemas: [commonTypesSchema] });
        this.validateExamples(typedSchema, definitionFile, issues, exampleValidator);
      }
    }
  }

  /** Examples make the static contract executable without assigning runtime semantics to annotations. */
  private validateExamples(schema: Record<string, unknown>, file: string, issues: DefinitionArtifactAuditIssue[], validator: SchemaValidator = this.validator): void {
    const examples = schema.examples;
    const negativeExamples = schema['x-negativeExamples'];
    if (!Array.isArray(examples) || examples.length === 0) {
      issues.push({ file, code: 'MISSING_POSITIVE_SCHEMA_EXAMPLES', message: 'Canonical core schema requires at least one valid positive example.' });
      return;
    }
    if (!Array.isArray(negativeExamples) || negativeExamples.length === 0) {
      issues.push({ file, code: 'MISSING_NEGATIVE_SCHEMA_EXAMPLES', message: 'Canonical core schema requires at least one invalid negative example.' });
      return;
    }
    for (const [index, example] of examples.entries()) {
      const result = validator.validate(schema, example);
      if (!result.valid) issues.push({ file, code: 'INVALID_POSITIVE_SCHEMA_EXAMPLE', message: `Positive example at index ${index} does not satisfy its schema.`, details: result.errors });
    }
    for (const [index, entry] of negativeExamples.entries()) {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry) || !('data' in entry)) {
        issues.push({ file, code: 'INVALID_NEGATIVE_SCHEMA_EXAMPLE', message: `Negative example at index ${index} must provide a data object and reason.` });
        continue;
      }
      const negative = entry as { data: unknown; reason?: unknown };
      if (typeof negative.reason !== 'string' || !negative.reason.trim()) issues.push({ file, code: 'INVALID_NEGATIVE_SCHEMA_EXAMPLE', message: `Negative example at index ${index} requires a reason.` });
      if (validator.validate(schema, negative.data).valid) issues.push({ file, code: 'ACCEPTED_NEGATIVE_SCHEMA_EXAMPLE', message: `Negative example at index ${index} unexpectedly satisfies its schema.` });
    }
  }

  private validateRelationshipDefinition(artifact: DefinitionArtifact, schema: Record<string, unknown>, file: string, issues: DefinitionArtifactAuditIssue[]): void {
    if (artifact.logicalType !== 'relationship-type-definition') issues.push({ file, code: 'RELATIONSHIP_DEFINITION_LOGICAL_TYPE', message: 'Relationship definitions must have logicalType "relationship-type-definition".' });
    const result = this.validator.validate(schema, this.materialize(artifact));
    if (!result.valid) issues.push({ file, code: 'INVALID_RELATIONSHIP_DEFINITION', message: 'Artifact does not materialize to a valid relationship-type-definition record.', details: result.errors });
  }

  private materialize(artifact: DefinitionArtifact): Record<string, unknown> {
    return { title: artifact.title, summary: artifact.summary, content: artifact.content, payload: artifact.payload, metadata: { ...artifact.metadata, timestamp: '2000-01-01T00:00:00Z' } };
  }

  private async validateModuleCatalog(catalogFile: string, moduleId: string, artifacts: Map<string, DefinitionArtifact>, issues: DefinitionArtifactAuditIssue[], counts: Record<ModuleInstallStatus, number>): Promise<void> {
    let catalog;
    try { catalog = await readModuleCatalog(catalogFile); }
    catch (error) { issues.push({ file: catalogFile, code: 'INVALID_MODULE_CATALOG', message: error instanceof Error ? error.message : String(error) }); return; }
    if (catalog.moduleId !== moduleId) issues.push({ file: catalogFile, code: 'MODULE_CATALOG_ID_MISMATCH', message: `Catalog moduleId ${catalog.moduleId} does not match module root ${moduleId}.` });
    const listed = new Set<string>();
    for (const entry of catalog.definitions) {
      let artifactFile: string;
      try { artifactFile = resolveCatalogArtifact(catalogFile, entry); }
      catch (error) { issues.push({ file: catalogFile, code: 'INVALID_CATALOG_ARTIFACT_PATH', message: error instanceof Error ? error.message : String(error) }); continue; }
      if (!listed.add(artifactFile)) issues.push({ file: catalogFile, code: 'DUPLICATE_CATALOG_ARTIFACT', message: `Catalog lists ${entry.artifact} more than once.` });
      const artifact = artifacts.get(artifactFile);
      if (!artifact) { issues.push({ file: catalogFile, code: 'CATALOG_ARTIFACT_NOT_FOUND', message: `Catalog entry ${entry.artifact} is not a module definition artifact.` }); continue; }
      counts[entry.installStatus]++;
      const expectedKind = artifact.artifactKind === 'record-schema-definition' ? 'record' : 'relationship';
      const identifier = expectedKind === 'record' ? artifact.payload.targetLogicalType : artifact.payload.isDefault === true ? undefined : artifact.payload.predicate;
      if (entry.kind !== expectedKind || (expectedKind === 'record' ? entry.logicalType : entry.predicate) !== identifier) issues.push({ file: catalogFile, code: 'CATALOG_ARTIFACT_MISMATCH', message: `Catalog metadata does not match ${entry.artifact}.` });
      if (entry.installStatus === 'future-reserved' && entry.runtimePrerequisites.length === 0) issues.push({ file: catalogFile, code: 'RESERVED_CAPABILITY_UNEXPLAINED', message: `Reserved entry ${entry.artifact} must declare runtime prerequisites.` });
    }
    for (const file of artifacts.keys()) if (!listed.has(file)) issues.push({ file: catalogFile, code: 'UNCATALOGED_DEFINITION_ARTIFACT', message: `Definition artifact ${relative(dirname(catalogFile), file)} is absent from the module catalog.` });
  }

  /** Every documented property must explain its semantic contract, not merely name it. */
  private validateSchemaDescriptions(schema: Record<string, unknown>, file: string, issues: DefinitionArtifactAuditIssue[]): void {
    const visit = (node: unknown, schemaPath: string): void => {
      if (!node || typeof node !== 'object' || Array.isArray(node)) return;
      const objectNode = node as Record<string, unknown>;
      const properties = objectNode.properties;
      if (properties && typeof properties === 'object' && !Array.isArray(properties)) {
        for (const [name, child] of Object.entries(properties as Record<string, unknown>)) {
          if (!child || typeof child !== 'object' || Array.isArray(child)) continue;
          const description = (child as Record<string, unknown>).description;
          if (typeof description !== 'string' || description.trim().length < 20) {
            issues.push({ file, code: 'MISSING_FIELD_DESCRIPTION', message: `Property ${schemaPath}.properties.${name} requires a detailed description of at least 20 characters.` });
          }
          visit(child, `${schemaPath}.properties.${name}`);
        }
      }
      const definitions = objectNode.$defs;
      if (definitions && typeof definitions === 'object' && !Array.isArray(definitions)) {
        for (const [name, child] of Object.entries(definitions as Record<string, unknown>)) visit(child, `${schemaPath}.$defs.${name}`);
      }
      if (objectNode.items) visit(objectNode.items, `${schemaPath}.items`);
      for (const keyword of ['allOf', 'anyOf', 'oneOf'] as const) {
        const branches = objectNode[keyword];
        if (Array.isArray(branches)) branches.forEach((branch, index) => visit(branch, `${schemaPath}.${keyword}[${index}]`));
      }
      for (const keyword of ['if', 'then', 'else', 'contains'] as const) if (objectNode[keyword]) visit(objectNode[keyword], `${schemaPath}.${keyword}`);
    };
    visit(schema, '$');
  }
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const object = value as Record<string, unknown>;
    return `{${Object.keys(object).sort().map((key) => `${JSON.stringify(key)}:${stableJson(object[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

export const definitionArtifactPathSegments = ['schemas', 'definitions'] as const;
export const isDefinitionArtifactPath = (file: string): boolean => file.split(sep).includes('definitions') && file.endsWith('.definition.json');