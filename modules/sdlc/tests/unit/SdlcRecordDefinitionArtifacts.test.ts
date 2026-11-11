import { access, readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SchemaValidator } from '../../../../src/core/schemas/SchemaValidator.js';
import { getInstallableDefinitions, readModuleCatalog, resolveCatalogArtifact } from '../../../../src/core/schemas/ModuleCatalog.js';

const modulesRoot = join(process.cwd(), 'modules');
const moduleRoot = join(modulesRoot, 'sdlc');
const timestamp = '2026-07-31T12:00:00Z';
const expected = {
  repository: { logicalId: 'schema_sdlc_repository', required: ['canonicalUrl', 'objectFormat'], payload: { canonicalUrl: 'https://example.test/vector', objectFormat: 'sha256' } },
  feature: { logicalId: 'schema_sdlc_feature', required: ['status'], payload: { status: 'active' } },
  product: { logicalId: 'schema_sdlc_product', required: ['kind', 'status', 'productBoundary'], payload: { kind: 'digital', status: 'active', productBoundary: { intendedUsers: [{ id: 'household', description: 'Members of one household planning meals together.' }], desiredOutcome: { statement: 'Create a weekly meal plan and grocery list.', observableResult: 'A household member can view the generated plan and list.' }, v1Inclusions: [{ id: 'weekly-plan', description: 'Create one weekly meal plan from selected meals.' }], explicitExclusions: [{ id: 'nutrition-tracking', description: 'Nutrition tracking is outside the first product scope.' }], authority: { kind: 'human', id: 'product-owner' }, repositoryDisposition: { state: 'unbound' } } } },
  application: { logicalId: 'schema_sdlc_application', required: ['kind', 'status', 'topology', 'owner'], payload: { kind: 'service', status: 'active', topology: 'distributed-member', owner: { kind: 'team', id: 'commerce-platform' } } },
  component: { logicalId: 'schema_sdlc_component', required: ['kind', 'identifier', 'status'], payload: { kind: 'module', identifier: 'orders', status: 'active', owner: { kind: 'team', id: 'commerce-platform' } } },
  'bounded-context': { logicalId: 'schema_sdlc_bounded_context', required: ['identifier', 'status', 'purpose', 'owner'], payload: { identifier: 'ordering', status: 'active', purpose: 'Own order capture, state transitions, and fulfillment intent.', owner: { kind: 'team', id: 'commerce-platform' } } },
  'data-domain': { logicalId: 'schema_sdlc_data_domain', required: ['identifier', 'kind', 'status', 'purpose', 'owner'], payload: { identifier: 'orders', kind: 'business', status: 'active', purpose: 'Govern order identity, lifecycle, and fulfillment intent.', classification: 'confidential', owner: { kind: 'team', id: 'commerce-platform' } } },
  'data-store': { logicalId: 'schema_sdlc_data_store', required: ['identifier', 'kind', 'technology', 'status', 'owner'], payload: { identifier: 'orders-primary', kind: 'relational', technology: 'PostgreSQL', status: 'active', owner: { kind: 'team', id: 'commerce-platform' } } },
  'application-interface': { logicalId: 'schema_sdlc_application_interface', required: ['identifier', 'kind', 'direction', 'protocol', 'status', 'owner'], payload: { identifier: 'orders.create', kind: 'command', direction: 'inbound', protocol: 'HTTPS', status: 'active', owner: { kind: 'team', id: 'commerce-platform' }, compatibility: 'versioned' } },
  'event-contract': { logicalId: 'schema_sdlc_event_contract', required: ['identifier', 'version', 'status', 'messageKind', 'schemaFormat', 'schema', 'compatibility', 'owner'], payload: { identifier: 'orders.created', version: '1.0.0', status: 'active', messageKind: 'event', schemaFormat: 'json-schema', schema: { type: 'object', required: ['orderId'] }, compatibility: 'backward-compatible', owner: { kind: 'team', id: 'commerce-platform' } } },
  requirement: { logicalId: 'schema_sdlc_requirement', required: ['kind', 'status', 'acceptanceCriteria'], payload: { kind: 'functional', status: 'active', acceptanceCriteria: [{ id: 'AC-trace', statement: 'Trace every change.' }] } },
  decision: { logicalId: 'schema_sdlc_decision', required: ['kind', 'status'], payload: { kind: 'architecture', status: 'accepted', alternatives: [{ id: 'ALT-catalog', summary: 'Use catalog artifacts.', outcome: 'selected' }] } },
  'change-request': { logicalId: 'schema_sdlc_change_request', required: ['kind', 'status'], payload: { kind: 'feature', status: 'accepted' } },
  'work-item': { logicalId: 'schema_sdlc_work_item', required: ['kind', 'status'], payload: { kind: 'task', status: 'open' } },
  'code-artifact': { logicalId: 'schema_sdlc_code_artifact', required: ['kind', 'repository', 'locator'], payload: { kind: 'file', repository: { namespace: 'default', logicalId: 'repository.vector' }, locator: { kind: 'file', uri: 'file:///repo/src/index.ts' } } },
  'test-case': { logicalId: 'schema_sdlc_test_case', required: ['kind', 'status', 'steps'], payload: { kind: 'unit', status: 'active', steps: [{ id: 'STEP-contract', action: 'Run artifact test.', expected: 'Schema validates.' }] } },
  'external-reference': { logicalId: 'schema_sdlc_external_reference', required: ['reference'], payload: { reference: { system: 'tracker', externalId: 'VDB-1' } } },
} as const;

type ExpectedType = keyof typeof expected;
interface Artifact { artifactKind: string; logicalId: string; logicalType: string; moduleId: string; title: string; content: string; payload: { targetLogicalType: string; jsonSchema: Record<string, unknown> }; metadata: { definitionVersion: number }; }

const document = (payload: Record<string, unknown>) => ({ title: 'Contract fixture', content: 'A complete document that exercises the embedded SDLC record contract.', payload, metadata: { timestamp } });

describe('SDLC Phase 1 record definition artifacts', () => {
    it('selects exactly the seventeen complete catalog-owned Phase 1 record contracts', async () => {
    const catalogFile = join(moduleRoot, 'module-catalog.json');
    const catalog = await readModuleCatalog(catalogFile);
    const entries = getInstallableDefinitions(catalog).filter((entry) => entry.kind === 'record' && entry.installStatus === 'phase-1-enabled');
    expect(entries.map((entry) => entry.logicalType).sort()).toEqual(Object.keys(expected).sort());

    const commonTypes = JSON.parse(await readFile(join(modulesRoot, 'core/schemas/common-types/core-common-types.schema.json'), 'utf8')) as Record<string, unknown>;
    const validator = new SchemaValidator({ trustedSchemas: [commonTypes] });
    for (const entry of entries) {
      const artifact = JSON.parse(await readFile(resolveCatalogArtifact(catalogFile, entry), 'utf8')) as Artifact;
      const contract = expected[entry.logicalType as ExpectedType];
      const payloadSchema = artifact.payload.jsonSchema.properties?.payload as { required?: unknown; additionalProperties?: unknown } | undefined;
      expect(artifact).toMatchObject({ artifactKind: 'record-schema-definition', logicalType: 'schema', moduleId: 'sdlc', logicalId: contract.logicalId, payload: { targetLogicalType: entry.logicalType } });
      expect(artifact.title.trim()).not.toBe(''); expect(artifact.content.trim()).not.toBe(''); expect(artifact.metadata.definitionVersion).toBeGreaterThan(0);
      expect(payloadSchema?.required).toEqual(contract.required); expect(payloadSchema?.additionalProperties).toBe(false);
      validator.assertCompilable(artifact.payload.jsonSchema);
      expect(validator.validate(artifact.payload.jsonSchema, document(contract.payload)).valid).toBe(true);
      expect(validator.validate(artifact.payload.jsonSchema, document({})).valid).toBe(false);
      if (entry.logicalType === 'product') {
        const schema = artifact.payload.jsonSchema as Record<string, unknown> & { examples?: unknown[]; 'x-negativeExamples'?: Array<{ data: unknown; reason: string }> };
        expect(schema.examples?.length).toBe(2);
        expect(schema['x-negativeExamples']?.length).toBe(4);
        for (const example of schema.examples ?? []) expect(validator.validate(schema, example).valid).toBe(true);
        for (const example of schema['x-negativeExamples'] ?? []) expect(validator.validate(schema, example.data).valid, example.reason).toBe(false);
      }
      if (entry.logicalType === 'application') {
        const schema = artifact.payload.jsonSchema as Record<string, unknown> & { examples?: unknown[]; 'x-negativeExamples'?: Array<{ data: unknown; reason: string }> };
        expect(schema.examples?.length).toBe(2);
        expect(schema['x-negativeExamples']?.length).toBe(3);
        for (const example of schema.examples ?? []) expect(validator.validate(schema, example).valid).toBe(true);
        for (const example of schema['x-negativeExamples'] ?? []) expect(validator.validate(schema, example.data), example.reason).toMatchObject({ valid: false });
      }
      if (entry.logicalType === 'component') {
        const schema = artifact.payload.jsonSchema as Record<string, unknown> & { examples?: unknown[]; 'x-negativeExamples'?: Array<{ data: unknown; reason: string }> };
        expect(schema.examples?.length).toBe(2);
        expect(schema['x-negativeExamples']?.length).toBe(3);
        for (const example of schema.examples ?? []) expect(validator.validate(schema, example).valid).toBe(true);
        for (const example of schema['x-negativeExamples'] ?? []) expect(validator.validate(schema, example.data), example.reason).toMatchObject({ valid: false });
      }
      if (entry.logicalType === 'bounded-context') {
        const schema = artifact.payload.jsonSchema as Record<string, unknown> & { examples?: unknown[]; 'x-negativeExamples'?: Array<{ data: unknown; reason: string }> };
        expect(schema.examples?.length).toBe(2);
        expect(schema['x-negativeExamples']?.length).toBe(3);
        for (const example of schema.examples ?? []) expect(validator.validate(schema, example).valid).toBe(true);
        for (const example of schema['x-negativeExamples'] ?? []) expect(validator.validate(schema, example.data), example.reason).toMatchObject({ valid: false });
      }
      if (entry.logicalType === 'data-domain') {
        const schema = artifact.payload.jsonSchema as Record<string, unknown> & { examples?: unknown[]; 'x-negativeExamples'?: Array<{ data: unknown; reason: string }> };
        expect(schema.examples?.length).toBe(2);
        expect(schema['x-negativeExamples']?.length).toBe(3);
        for (const example of schema.examples ?? []) expect(validator.validate(schema, example).valid).toBe(true);
        for (const example of schema['x-negativeExamples'] ?? []) expect(validator.validate(schema, example.data), example.reason).toMatchObject({ valid: false });
      }
      if (entry.logicalType === 'data-store') {
        const schema = artifact.payload.jsonSchema as Record<string, unknown> & { examples?: unknown[]; 'x-negativeExamples'?: Array<{ data: unknown; reason: string }> };
        expect(schema.examples?.length).toBe(2);
        expect(schema['x-negativeExamples']?.length).toBe(3);
        for (const example of schema.examples ?? []) expect(validator.validate(schema, example).valid).toBe(true);
        for (const example of schema['x-negativeExamples'] ?? []) expect(validator.validate(schema, example.data), example.reason).toMatchObject({ valid: false });
      }
      if (entry.logicalType === 'application-interface') {
        const schema = artifact.payload.jsonSchema as Record<string, unknown> & { examples?: unknown[]; 'x-negativeExamples'?: Array<{ data: unknown; reason: string }> };
        expect(schema.examples?.length).toBe(2);
        expect(schema['x-negativeExamples']?.length).toBe(3);
        for (const example of schema.examples ?? []) expect(validator.validate(schema, example).valid).toBe(true);
        for (const example of schema['x-negativeExamples'] ?? []) expect(validator.validate(schema, example.data), example.reason).toMatchObject({ valid: false });
      }
      if (entry.logicalType === 'event-contract') {
        const schema = artifact.payload.jsonSchema as Record<string, unknown> & { examples?: unknown[]; 'x-negativeExamples'?: Array<{ data: unknown; reason: string }> };
        expect(schema.examples?.length).toBe(2);
        expect(schema['x-negativeExamples']?.length).toBe(3);
        for (const example of schema.examples ?? []) expect(validator.validate(schema, example).valid).toBe(true);
        for (const example of schema['x-negativeExamples'] ?? []) expect(validator.validate(schema, example.data), example.reason).toMatchObject({ valid: false });
      }
    }
  });

  it('keeps definition artifacts as the sole editable SDLC schema source', async () => {
    const recordsDirectory = join(moduleRoot, 'schemas/definitions/records');
    const files = await readdir(recordsDirectory);
    expect(files.filter((file) => file.endsWith('.schema.json'))).toEqual([]);
    await expect(access(join(recordsDirectory, 'sdlc-record-requirement.definition.json'))).resolves.toBeUndefined();
  });
});