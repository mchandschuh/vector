import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SchemaValidator } from '../../../../src/core/schemas/SchemaValidator.js';

const artifactPath = join(process.cwd(), 'modules/personal/schemas/definitions/records/personal-record-note.definition.json');

describe('personal note schema', () => {
  it('accepts every positive example and rejects every declared negative example', async () => {
    const definition = JSON.parse(await readFile(artifactPath, 'utf8')) as {
      payload: { jsonSchema: Record<string, unknown> };
    };
    const schema = definition.payload.jsonSchema as Record<string, unknown> & {
      examples: readonly unknown[];
      'x-negativeExamples': readonly { data: unknown; reason: string }[];
    };
    const validator = new SchemaValidator();

    validator.assertCompilable(schema);
    for (const example of schema.examples) {
      expect(validator.validate(schema, example), JSON.stringify(example)).toMatchObject({ valid: true });
    }
    for (const example of schema['x-negativeExamples']) {
      expect(validator.validate(schema, example.data), example.reason).toMatchObject({ valid: false });
    }
  });

  it('accepts the generic content-based add shape with system metadata', async () => {
    const definition = JSON.parse(await readFile(artifactPath, 'utf8')) as { payload: { jsonSchema: Record<string, unknown> } };
    const validator = new SchemaValidator();
    expect(validator.validate(definition.payload.jsonSchema, {
      title: 'A note',
      content: 'Normalized personal knowledge.',
      metadata: { timestamp: '2026-11-09T00:00:00Z' },
    })).toMatchObject({ valid: true });
  });
});