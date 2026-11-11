import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SchemaValidator } from '../../../../src/core/schemas/SchemaValidator.js';

const artifactPath = fileURLToPath(new URL('../../schemas/definitions/records/sdlc-record-design-spec.definition.json', import.meta.url));
const designBriefPath = fileURLToPath(new URL('../../schemas/definitions/records/sdlc-record-design-brief.definition.json', import.meta.url));
const artifact = JSON.parse(readFileSync(artifactPath, 'utf8'));
const schema = artifact.payload.jsonSchema;

describe('P9-60 base design-spec definition', () => {
  it('is a closed proposal-only pre-commit record contract', () => {
    expect(artifact.payload.targetLogicalType).toBe('design-spec');
    expect(schema.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
    expect(schema.additionalProperties).toBe(false);
    expect(schema.properties.payload.additionalProperties).toBe(false);
    expect(schema.properties.payload.properties.lifecycle.const).toBe('proposed');
    expect(schema.properties.payload.properties).not.toHaveProperty('plannedCommit');
    expect(schema.properties.payload.properties).not.toHaveProperty('baseSnapshot');
    expect(schema.properties.payload.properties).not.toHaveProperty('ready');
  });

  it('defines addressable structural containers without repository implementation fields', () => {
    const payload = schema.properties.payload.properties;
    expect(['concerns', 'actors', 'externalSystems', 'flows', 'components', 'dataEntities', 'views'].every((key) => key in payload)).toBe(true);
    expect(schema.$defs.component.properties).not.toHaveProperty('repositoryPath');
    expect(schema.$defs.view.required).toEqual(expect.arrayContaining(['viewpoint', 'coveredElements', 'omissions']));
    expect(schema.$defs.elementRef.properties.kind.enum).toContain('boundary');
  });

  it('defines behavioral and traceability shapes without claiming readiness', () => {
    const payload = schema.properties.payload.properties;
    expect(['interfaces', 'stateMachines', 'qualityScenarios', 'obligations', 'failures', 'observability', 'traceability'].every((key) => key in payload)).toBe(true);
    expect(schema.$defs.qualityScenario.required).toContain('responseMeasure');
    expect(schema.$defs.stateMachine.properties.transitions.items.required).toEqual(expect.arrayContaining(['guard', 'authority', 'illegalDisposition', 'idempotency', 'recovery']));
    expect(payload).not.toHaveProperty('designStrategyReady');
  });

  it('defines behavioral and traceability shapes without claiming readiness', () => {
    const payload = schema.properties.payload.properties;
    expect(['interfaces', 'stateMachines', 'qualityScenarios', 'obligations', 'failures', 'observability', 'traceability'].every((key) => key in payload)).toBe(true);
    expect(schema.$defs.qualityScenario.required).toContain('responseMeasure');
    expect(schema.$defs.stateMachine.properties.transitions.items.required).toEqual(expect.arrayContaining(['guard', 'authority', 'illegalDisposition', 'idempotency', 'recovery']));
    expect(payload).not.toHaveProperty('designStrategyReady');
  });

  it('compiles and executes every positive and negative example', () => {
    const validator = new SchemaValidator();
    validator.assertCompilable(schema);
    for (const example of schema.examples) expect(validator.validate(schema, example).valid).toBe(true);
    for (const example of schema['x-negativeExamples']) {
      expect(validator.validate(schema, example.data).valid, example.reason).toBe(false);
    }
  });

  it('leaves the commit-scoped design-brief contract intact', () => {
    const brief = JSON.parse(readFileSync(designBriefPath, 'utf8')).payload.jsonSchema;
    expect(brief.properties.payload.required).toEqual(expect.arrayContaining(['plannedCommit', 'repository', 'baseSnapshot', 'findings', 'validationPlan']));
    expect(brief.properties.payload.additionalProperties).toBe(false);
  });
});