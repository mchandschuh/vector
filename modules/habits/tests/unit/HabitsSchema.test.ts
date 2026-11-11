import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SchemaValidator } from '../../../../src/core/schemas/SchemaValidator.js';
import { vdbDomainModule } from '../../index.mjs';

describe('habits definition schemas', () => {
  it('accept every positive example and reject every declared negative example', () => {
    const validator = new SchemaValidator();
    for (const schema of vdbDomainModule.schemas) {
      validator.assertCompilable(schema.jsonSchema as Record<string, unknown>);
      const jsonSchema = schema.jsonSchema as Record<string, unknown> & {
        examples?: readonly unknown[];
        'x-negativeExamples'?: readonly { data: unknown; reason: string }[];
      };
      for (const example of jsonSchema.examples ?? []) {
        expect(validator.validate(jsonSchema, example), `${schema.targetLogicalType}: ${JSON.stringify(example)}`).toMatchObject({ valid: true });
      }
      for (const example of jsonSchema['x-negativeExamples'] ?? []) {
        expect(validator.validate(jsonSchema, example.data), `${schema.targetLogicalType}: ${example.reason}`).toMatchObject({ valid: false });
      }
    }
  });

  it('keeps null score dimensions distinct from a substantive zero', () => {
    const scoreSchema = vdbDomainModule.schemas.find((schema) => schema.targetLogicalType === 'habit-score')!;
    const validator = new SchemaValidator();
    const base = {
      title: 'Score',
      payload: {
        methodology: 'growth-centric-habit-framework-v1',
        method: 'inference',
        horizonDays: 90,
        confidence: 'medium',
        scores: {
          physical: 0,
          cognitive: null,
          psychological: null,
          experiential: null,
          social: null,
          autonomy: null,
          resourceCost: null,
          initiationFeasibility: null,
          maintenanceFeasibility: null,
          recoveryRobustness: null,
        },
        rationale: 'Zero is an explicit estimate while null is unknown.',
        scoredAt: '2026-11-10T20:10:00Z',
      },
      metadata: { timestamp: '2026-11-10T20:10:00Z' },
    };
    expect(validator.validate(scoreSchema.jsonSchema as Record<string, unknown>, base)).toMatchObject({ valid: true });
  });

  it('keeps the checked-in habit artifact aligned with the module contribution', async () => {
    const artifactPath = join(process.cwd(), 'modules/habits/schemas/definitions/records/habits-record-habit.definition.json');
    const artifact = JSON.parse(await readFile(artifactPath, 'utf8')) as { payload: { targetLogicalType: string } };
    expect(artifact.payload.targetLogicalType).toBe('habit');
  });
});