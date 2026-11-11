import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SchemaValidator } from '../../../../src/core/schemas/SchemaValidator.js';

const root = join(process.cwd(), 'modules');
const types = ['execution-run', 'execution-result', 'review', 'evidence', 'code-snapshot', 'git-commit-projection', 'ref-observation', 'clarification-request'];

describe('SDLC Phase 2 record contracts', () => {
  it('has closed, documented payload schemas with positive and negative structural fixtures', async () => {
    const common = JSON.parse(await readFile(join(root, 'core/schemas/common-types/core-common-types.schema.json'), 'utf8'));
    const validator = new SchemaValidator({ trustedSchemas: [common] });
    for (const type of types) {
      const definition = JSON.parse(await readFile(join(root, `sdlc/schemas/definitions/records/sdlc-record-${type}.definition.json`), 'utf8'));
      const payload = definition.payload.jsonSchema.properties.payload;
      expect(definition).toMatchObject({ artifactKind: 'record-schema-definition', moduleId: 'sdlc', payload: { targetLogicalType: type } });
      expect(payload).toMatchObject({ type: 'object', additionalProperties: false });
      expect(payload.required.length).toBeGreaterThan(0);
      expect(Object.values(payload.properties).every((field: any) => typeof field.description === 'string' && field.description.length >= 20)).toBe(true);
      validator.assertCompilable(definition.payload.jsonSchema);
      expect(validator.validate(definition.payload.jsonSchema, { title: 'x', metadata: { timestamp: '2026-08-03T00:00:00Z' }, payload: {} }).valid).toBe(false);
    }
  });

  it('preserves explicit artifact availability and stable clarification question identity', async () => {
    for (const type of ['execution-result', 'evidence', 'code-snapshot']) {
      const definition = JSON.parse(await readFile(join(root, `sdlc/schemas/definitions/records/sdlc-record-${type}.definition.json`), 'utf8'));
      expect(JSON.stringify(definition)).toContain('availability');
    }
    const clarification = JSON.parse(await readFile(join(root, 'sdlc/schemas/definitions/records/sdlc-record-clarification-request.definition.json'), 'utf8'));
    const question = clarification.payload.jsonSchema.properties.payload.properties.questions.items;
    expect(question.required).toEqual(expect.arrayContaining(['questionId', 'answerFormat', 'affectedRefs', 'blocksGates', 'state']));
  });

  it('accepts the clarification Workflow extension and closed attributed answer details through the production validator', async () => {
    const common = JSON.parse(await readFile(join(root, 'core/schemas/common-types/core-common-types.schema.json'), 'utf8'));
    const validator = new SchemaValidator({ trustedSchemas: [common] });
    const definition = JSON.parse(await readFile(join(root, 'sdlc/schemas/definitions/records/sdlc-record-clarification-request.definition.json'), 'utf8'));
    const exact = (logicalId: string) => ({ namespace: 'p818_schema', logicalId, recordId: `${logicalId}-v1`, version: 1 });
    const valid = {
      title: 'P8-18 clarification',
      metadata: { timestamp: '2026-09-17T00:00:00Z' },
      payload: {
        status: 'open',
        requestedBy: { kind: 'human', id: 'human' },
        intendedAnswerer: { kind: 'human', id: 'human' },
        createdAt: '2026-09-17T00:00:00Z',
        questions: [{ questionId: 'language', text: 'Choose a language.', rationale: 'The command is ambiguous.', required: true, answerFormat: 'single-choice', choices: ['javascript', 'python'], affectedRefs: [exact('work')], blocksGates: ['implementation-start'], state: 'open' }],
        assumptions: [],
        extensions: { 'sdlc.clarification-workflow': { workItem: exact('work'), requirement: exact('requirement'), repository: exact('repository'), branch: 'main', attempt: exact('attempt'), wait: exact('wait'), intendedAnswerer: { kind: 'human', id: 'human' }, languagePolicy: { selected: 'javascript', aliases: ['js', 'javascript'] }, executionRequirement: { profile: exact('profile'), roleId: 'sdlc.clarification-author@1', requiredCapabilityIds: ['cap.ask-human'] } } },
      },
    };
    expect(validator.validate(definition.payload.jsonSchema, valid).valid).toBe(true);
    expect(validator.validate(definition.payload.jsonSchema, { ...valid, payload: { ...valid.payload, unexpected: true } }).valid).toBe(false);
    const answered = structuredClone(valid);
    answered.payload.status = 'answered';
    answered.payload.questions[0].state = 'answered';
    answered.payload.questions[0].answer = { value: 'javascript', answeredBy: { kind: 'human', id: 'human' }, answeredAt: '2026-09-17T00:01:00Z', language: 'javascript', explanation: 'JavaScript is required for the declared package.' };
    expect(validator.validate(definition.payload.jsonSchema, answered).valid).toBe(true);
    answered.payload.questions[0].answer.unexpected = true;
    expect(validator.validate(definition.payload.jsonSchema, answered).valid).toBe(false);
  });

  it('accepts only complete exact readiness projections for U1 requirement, design, and test gates', async () => {
    const common = JSON.parse(await readFile(join(root, 'core/schemas/common-types/core-common-types.schema.json'), 'utf8'));
    const validator = new SchemaValidator({ trustedSchemas: [common] });
    const exact = (logicalId: string) => ({ namespace: 'p818_schema', logicalId, recordId: `${logicalId}-v1`, version: 1 });
    const readiness = { state: 'ready', current: true, authorized: true, owner: { kind: 'human', id: 'human' }, scope: { repository: exact('repository'), branch: 'main' } };
    const records = {
      requirement: { title: 'Requirement', metadata: { timestamp: '2026-09-18T00:00:00Z' }, payload: { kind: 'functional', status: 'active', acceptanceCriteria: [{ id: 'AC-READINESS', statement: 'Gate readiness is explicit.' }], readiness } },
      'design-brief': { title: 'Design', metadata: { timestamp: '2026-09-18T00:00:00Z' }, payload: { plannedCommit: exact('plan'), repository: exact('repository'), baseSnapshot: exact('snapshot'), findings: [{ id: 'FIND-READINESS', summary: 'Gate readiness is explicit.' }], validationPlan: [exact('test')], readiness } },
      'test-case': { title: 'Test', metadata: { timestamp: '2026-09-18T00:00:00Z' }, payload: { kind: 'acceptance', status: 'active', steps: [{ id: 'STEP-READINESS', action: 'Evaluate readiness.', expected: 'Ready.' }], readiness } },
    };
    for (const [type, record] of Object.entries(records)) {
      const definition = JSON.parse(await readFile(join(root, `sdlc/schemas/definitions/records/sdlc-record-${type}.definition.json`), 'utf8'));
      expect(validator.validate(definition.payload.jsonSchema, record).valid).toBe(true);
      const invalid = structuredClone(record);
      delete invalid.payload.readiness.scope.branch;
      expect(validator.validate(definition.payload.jsonSchema, invalid).valid).toBe(false);
    }
  });
});