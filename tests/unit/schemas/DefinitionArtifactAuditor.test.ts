import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { afterEach, describe, expect, it } from 'vitest';
import { DefinitionArtifactAuditor } from '../../../src/core/schemas/DefinitionArtifactAuditor.js';
import { SchemaValidator } from '../../../src/core/schemas/SchemaValidator.js';
import { coreModuleRoot } from '../../../src/core/modules/moduleLocations.js';

// The core module ships with Vector; the domain module is a synthetic test fixture.
const coreRoot = coreModuleRoot();
const fixtureModule = join(process.cwd(), 'tests', 'fixtures', 'modules', 'definition-audit');
const domain = 'definition-audit';
const temporaryRoots: string[] = [];

/** A modules root holding copies of the core module and the fixture domain module. */
async function copiedModules(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'vector-definition-audit-'));
  temporaryRoots.push(root);
  await cp(coreRoot, join(root, 'core'), { recursive: true });
  await cp(fixtureModule, join(root, domain), { recursive: true });
  return root;
}

afterEach(async () => {
  await Promise.all(temporaryRoots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe('DefinitionArtifactAuditor', () => {
  it('validates the core module and a domain module laid out under one root', async () => {
    const report = await new DefinitionArtifactAuditor().auditModuleRoot(await copiedModules());

    expect(report.issues).toEqual([]);
    expect(report.valid).toBe(true);
    expect(report.moduleCount).toBe(2);
    expect(report.recordDefinitionCount).toBe(7);
    expect(report.relationshipDefinitionCount).toBe(4);
  });

  it('validates module repositories named vector-module-<moduleId> in separate directories', async () => {
    const root = await copiedModules();
    const repository = join(root, 'repositories', `vector-module-${domain}`);
    await cp(join(root, domain), repository, { recursive: true });
    const report = await new DefinitionArtifactAuditor().auditModules({ coreRoot: join(root, 'core'), moduleRoots: [repository] });

    expect(report.issues).toEqual([]);
    expect(report.valid).toBe(true);
    expect(report.moduleCount).toBe(2);
  });

  it('rejects a module repository whose name does not match its module id', async () => {
    const root = await copiedModules();
    const repository = join(root, 'repositories', 'vector-module-other');
    await cp(join(root, domain), repository, { recursive: true });
    const report = await new DefinitionArtifactAuditor().auditModules({ coreRoot: join(root, 'core'), moduleRoots: [repository] });

    expect(report.valid).toBe(false);
    expect(report.issues).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'MODULE_ID_MISMATCH' })]));
  });

  it('makes schema_schema accept its complete persisted payload and reject the old incomplete shape', async () => {
    const artifact = JSON.parse(await readFile(join(coreRoot, 'schemas', 'definitions', 'records', 'core-record-schema-definition.definition.json'), 'utf8')) as {
      title: string; content: string; payload: { targetLogicalType: string; jsonSchema: Record<string, unknown> }; metadata: Record<string, unknown>;
    };
    const validator = new SchemaValidator();
    const envelope = {
      title: artifact.title, content: artifact.content,
      payload: { targetLogicalType: artifact.payload.targetLogicalType, schemaFormat: 'json-schema', schemaDialect: 'https://json-schema.org/draft/2020-12/schema', jsonSchema: artifact.payload.jsonSchema },
      metadata: { ...artifact.metadata, timestamp: '2024-01-01T00:00:00Z' },
    };

    expect(validator.validate(artifact.payload.jsonSchema, envelope).valid).toBe(true);
    expect(validator.validate(artifact.payload.jsonSchema, { ...envelope, payload: { targetLogicalType: 'schema', jsonSchema: {} } }).valid).toBe(false);
  });

  it('rejects a moduleId that does not match its module root before loading', async () => {
    const root = await copiedModules();
    const file = join(root, domain, 'schemas', 'definitions', 'records', 'sample-record-requirement.definition.json');
    const artifact = JSON.parse(await (await import('node:fs/promises')).readFile(file, 'utf8')) as Record<string, unknown>;
    artifact.moduleId = 'wrong-module';
    await writeFile(file, `${JSON.stringify(artifact)}\n`);

    const report = await new DefinitionArtifactAuditor().auditModuleRoot(root);
    expect(report.valid).toBe(false);
    expect(report.issues).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'MODULE_ID_MISMATCH' })]));
  });

  it('rejects a record definition with a non-compilable embedded schema', async () => {
    const root = await copiedModules();
    const file = join(root, domain, 'schemas', 'definitions', 'records', 'sample-record-requirement.definition.json');
    const artifact = JSON.parse(await (await import('node:fs/promises')).readFile(file, 'utf8')) as { payload: { jsonSchema: Record<string, unknown> } };
    artifact.payload.jsonSchema.type = 123;
    await writeFile(file, `${JSON.stringify(artifact)}\n`);

    const report = await new DefinitionArtifactAuditor().auditModuleRoot(root);
    expect(report.valid).toBe(false);
    expect(report.issues).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'EMBEDDED_SCHEMA_NOT_COMPILABLE' })]));
  });

  it('rejects duplicate logical IDs across trusted module artifacts', async () => {
    const root = await copiedModules();
    const source = join(root, domain, 'schemas', 'definitions', 'records', 'sample-record-requirement.definition.json');
    const duplicate = join(root, domain, 'schemas', 'definitions', 'records', 'sample-record-feature.definition.json');
    const artifact = JSON.parse(await readFile(source, 'utf8')) as { logicalId: string };
    const existing = JSON.parse(await readFile(duplicate, 'utf8')) as { logicalId: string };
    artifact.logicalId = existing.logicalId;
    await writeFile(source, `${JSON.stringify(artifact)}\n`);

    const report = await new DefinitionArtifactAuditor().auditModuleRoot(root);
    expect(report.valid).toBe(false);
    expect(report.issues).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'DUPLICATE_LOGICAL_ID' })]));
    expect(existing.logicalId).toBeTruthy();
  });

  it('rejects an embedded schema reference outside trusted common types', async () => {
    const root = await copiedModules();
    const file = join(root, domain, 'schemas', 'definitions', 'records', 'sample-record-requirement.definition.json');
    const artifact = JSON.parse(await readFile(file, 'utf8')) as { payload: { jsonSchema: { properties: { payload: Record<string, unknown> } } } };
    artifact.payload.jsonSchema.properties.payload.$ref = 'https://example.invalid/foreign.schema.json#/$defs/unsafe';
    await writeFile(file, `${JSON.stringify(artifact)}\n`);

    const report = await new DefinitionArtifactAuditor().auditModuleRoot(root);
    expect(report.valid).toBe(false);
    expect(report.issues).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'UNTRUSTED_EXTERNAL_SCHEMA_REF' })]));
  });

  it('materializes the system timestamp in memory without requiring it in an artifact', async () => {
    const root = await copiedModules();
    const file = join(root, domain, 'schemas', 'definitions', 'records', 'sample-record-requirement.definition.json');
    const artifact = JSON.parse(await readFile(file, 'utf8')) as { metadata: Record<string, unknown> };
    delete artifact.metadata.timestamp;
    await writeFile(file, `${JSON.stringify(artifact)}\n`);

    const report = await new DefinitionArtifactAuditor().auditModuleRoot(root);
    expect(report.valid).toBe(true);
    expect(report.issues).toEqual([]);
  });

  it('rejects a non-compilable core meta-schema before definitions can load', async () => {
    const root = await copiedModules();
    const file = join(root, 'core', 'schemas', 'definitions', 'records', 'core-record-module-installation.schema.json');
    const schema = JSON.parse(await (await import('node:fs/promises')).readFile(file, 'utf8')) as Record<string, unknown>;
    schema.type = 123;
    await writeFile(file, `${JSON.stringify(schema)}\n`);

    const report = await new DefinitionArtifactAuditor().auditModuleRoot(root);
    expect(report.valid).toBe(false);
    expect(report.issues).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'CORE_SCHEMA_NOT_COMPILABLE' })]));
  });

  it('rejects a non-compilable common-types resource before definitions can load', async () => {
    const root = await copiedModules();
    const file = join(root, 'core', 'schemas', 'common-types', 'core-common-types.schema.json');
    const schema = JSON.parse(await (await import('node:fs/promises')).readFile(file, 'utf8')) as Record<string, unknown>;
    schema.$id = 123;
    await writeFile(file, `${JSON.stringify(schema)}\n`);

    const report = await new DefinitionArtifactAuditor().auditModuleRoot(root);
    expect(report.valid).toBe(false);
    expect(report.issues).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'COMMON_TYPES_NOT_COMPILABLE' })]));
  });

  it('rejects an incomplete named relationship policy before loading', async () => {
    const root = await copiedModules();
    const file = join(root, domain, 'schemas', 'definitions', 'relationships', 'sample-relationship-implements.definition.json');
    const artifact = JSON.parse(await readFile(file, 'utf8')) as { payload: Record<string, unknown> };
    delete artifact.payload.crossNamespace;
    await writeFile(file, `${JSON.stringify(artifact)}\n`);

    const report = await new DefinitionArtifactAuditor().auditModuleRoot(root);
    expect(report.valid).toBe(false);
    expect(report.issues).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'INVALID_RELATIONSHIP_DEFINITION' })]));
  });

  it('rejects a schema field without a detailed description before loading', async () => {
    const root = await copiedModules();
    const file = join(root, domain, 'schemas', 'definitions', 'records', 'sample-record-requirement.definition.json');
    const artifact = JSON.parse(await readFile(file, 'utf8')) as {
      payload: { jsonSchema: { properties: { payload: { properties: Record<string, Record<string, unknown>> } } } };
    };
    delete artifact.payload.jsonSchema.properties.payload.properties.acceptanceCriteria?.description;
    await writeFile(file, `${JSON.stringify(artifact)}\n`);

    const report = await new DefinitionArtifactAuditor().auditModuleRoot(root);
    expect(report.valid).toBe(false);
    expect(report.issues).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'MISSING_FIELD_DESCRIPTION' })]));
  });

  it('rejects a definition artifact omitted from its trusted module catalog', async () => {
    const root = await copiedModules();
    const file = join(root, domain, 'module-catalog.json');
    const catalog = JSON.parse(await readFile(file, 'utf8')) as { definitions: unknown[] };
    catalog.definitions.pop();
    await writeFile(file, `${JSON.stringify(catalog)}\n`);

    const report = await new DefinitionArtifactAuditor().auditModuleRoot(root);
    expect(report.valid).toBe(false);
    expect(report.issues).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'UNCATALOGED_DEFINITION_ARTIFACT' })]));
  });

  it('rejects a stale derived core schema extract', async () => {
    const root = await copiedModules();
    const file = join(root, 'core', 'schemas', 'definitions', 'records', 'core-record-module-installation.schema.json');
    const schema = JSON.parse(await readFile(file, 'utf8')) as { title: string };
    schema.title = 'Manually edited extract';
    await writeFile(file, `${JSON.stringify(schema)}\n`);

    const report = await new DefinitionArtifactAuditor().auditModuleRoot(root);
    expect(report.valid).toBe(false);
    expect(report.issues).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'CORE_SCHEMA_EXTRACT_STALE' })]));
  });

  it('rejects a negative core schema example that unexpectedly validates', async () => {
    const root = await copiedModules();
    const file = join(root, 'core', 'schemas', 'definitions', 'records', 'core-record-relationship-assertion.definition.json');
    const artifact = JSON.parse(await readFile(file, 'utf8')) as { payload: { jsonSchema: { examples: unknown[]; 'x-negativeExamples': Array<{ data: unknown }> } } };
    artifact.payload.jsonSchema['x-negativeExamples'][0].data = artifact.payload.jsonSchema.examples[0];
    await writeFile(file, `${JSON.stringify(artifact)}\n`);

    const report = await new DefinitionArtifactAuditor().auditModuleRoot(root);
    expect(report.valid).toBe(false);
    expect(report.issues).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'ACCEPTED_NEGATIVE_SCHEMA_EXAMPLE' })]));
  });
});