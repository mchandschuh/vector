import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { SchemaValidator } from '../../../../src/core/schemas/SchemaValidator.js';
import { sdlcPlannedCommitTargetProvider, SDLC_PLANNED_COMMIT_TARGET_PROVIDER_ID } from '../../src/SdlcPlannedCommitTargetProvider.mjs';

const root = join(process.cwd(), 'modules', 'sdlc');
const types = ['planned-commit', 'design-brief', 'execution-policy-profile', 'execution-package'] as const;
const ref = (logicalId: string, recordId = `${logicalId}-v1`, version = 1) => ({ namespace: 'team', logicalId, recordId, version });
const payload = (overrides: Record<string, unknown> = {}) => ({
  status: 'planned', parentWorkItem: ref('work'), acceptanceCriteria: [{ requirement: ref('requirement', 'requirement-v2', 2), criterionId: 'AC-workflow-target' }], plannedTests: [{ test: ref('test'), stepId: 'STEP-target-registration' }], changeBoundary: { locators: ['src/core/workflow/**'] }, predecessors: [ref('predecessor')], rollbackBoundary: { description: 'Revert the isolated target registration change.' }, repository: ref('repository'), branch: 'main', baseSnapshot: ref('snapshot'), executionPolicy: ref('policy'), executionPackage: ref('package'), readinessInputs: { decisions: [], clarifications: [], contexts: [] }, completionPolicy: 'candidate-review-required', updatePolicy: { successorOn: ['requirement'], staleOn: ['snapshot'], reapprovalOn: ['policy'] }, ...overrides,
});
const record = (value = payload(), version = 1, recordId = `planned-v${version}`) => ({ ref: ref('planned-commit', recordId, version), logicalType: 'planned-commit', title: 'Register target', payload: value });

describe('SDLC Phase 06 planning artifacts and planned-commit target provider', () => {
  it('compiles each closed Draft 2020-12 schema and executes every documented positive and negative example', async () => {
    const commonTypes = JSON.parse(await readFile(join(root, '..', 'core', 'schemas', 'common-types', 'core-common-types.schema.json'), 'utf8')) as Record<string, unknown>;
    for (const type of types) {
      const artifact = JSON.parse(await readFile(join(root, `schemas/definitions/records/sdlc-record-${type}.definition.json`), 'utf8'));
      const schema = artifact.payload.jsonSchema;
      const validator = new SchemaValidator({ trustedSchemas: [commonTypes] });
      expect(schema).toMatchObject({ $schema: 'https://json-schema.org/draft/2020-12/schema', type: 'object', additionalProperties: false });
      validator.assertCompilable(schema);
      expect(schema.examples.every((example: unknown) => validator.validate(schema, example).valid), `${type} positive examples`).toBe(true);
      expect(schema['x-negativeExamples'].every((example: { data: unknown }) => !validator.validate(schema, example.data).valid), `${type} negative examples`).toBe(true);
      expect(JSON.stringify(schema)).toContain('"version"');
    }
  });

  it('maps one fully exact planned commit through the generic provider without persistence capability', async () => {
    const result = await sdlcPlannedCommitTargetProvider.resolveTarget(record());
    expect(sdlcPlannedCommitTargetProvider).toMatchObject({ providerId: SDLC_PLANNED_COMMIT_TARGET_PROVIDER_ID, version: '1.0.0' });
    expect(result).toMatchObject({ providerId: SDLC_PLANNED_COMMIT_TARGET_PROVIDER_ID, target: record().ref, repositoryScope: { repository: ref('repository'), branch: 'main' } });
    expect(result?.versionDigest).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(result).not.toHaveProperty('storage'); expect(result).not.toHaveProperty('transaction'); expect(result).not.toHaveProperty('repository');
  });

  it.each([
    ['wrong logical type', { ...record(), logicalType: 'work-item' }],
    ['superseded target', record(payload({ status: 'superseded' }))],
    ['unversioned parent', record(payload({ parentWorkItem: { namespace: 'team', logicalId: 'work', recordId: 'work-v1' } }))],
    ['missing criterion nested ID', record(payload({ acceptanceCriteria: [{ requirement: ref('requirement') }] }))],
    ['cross-namespace base snapshot', record(payload({ baseSnapshot: { ...ref('snapshot'), namespace: 'other' } }))],
  ])('rejects %s rather than producing a Workflow target', async (_name, input) => {
    await expect(sdlcPlannedCommitTargetProvider.resolveTarget(input)).resolves.toBeNull();
  });

  it('preserves successor and split history as distinct exact targets linked by predecessor references', async () => {
    const original = record(payload({ predecessors: [] }), 1, 'planned-original-v1');
    const successor = record(payload({ predecessors: [original.ref], changeBoundary: { locators: ['src/core/workflow/WorkflowTargetService.ts'] } }), 2, 'planned-successor-v2');
    const split = record(payload({ predecessors: [original.ref], changeBoundary: { locators: ['src/core/workflow/PostgresWorkflowTargetRegistrationRepository.ts'] } }), 1, 'planned-split-v1');
    const [first, next, child] = await Promise.all([original, successor, split].map((entry) => sdlcPlannedCommitTargetProvider.resolveTarget(entry)));
    expect(first?.target).toEqual(original.ref); expect(next?.target).toEqual(successor.ref); expect(child?.target).toEqual(split.ref);
    expect(new Set([first?.target.recordId, next?.target.recordId, child?.target.recordId]).size).toBe(3);
    expect((successor.payload as any).predecessors).toEqual([original.ref]); expect((split.payload as any).predecessors).toEqual([original.ref]);
    expect(next?.versionDigest).not.toBe(first?.versionDigest); expect(child?.versionDigest).not.toBe(first?.versionDigest);
  });
});