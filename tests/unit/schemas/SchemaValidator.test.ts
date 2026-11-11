import { describe, expect, it } from 'vitest';
import { SchemaValidator } from '../../../src/core/schemas/SchemaValidator.js';

describe('SchemaValidator', () => {
  it('returns valid=true for matching data', () => {
    const validator = new SchemaValidator();
    const schema = {
      type: 'object',
      required: ['title'],
      properties: {
        title: { type: 'string' },
      },
    } as const;

    const result = validator.validate(schema, { title: 'ok' });
    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it('enforces the built-in date-time format used by default schemas', () => {
    const validator = new SchemaValidator();
    const result = validator.validate(
      { type: 'object', properties: { timestamp: { type: 'string', format: 'date-time' } }, required: ['timestamp'] },
      { timestamp: 'not-a-timestamp' }
    );

    expect(result.valid).toBe(false);
    expect(result.errors).toEqual(expect.arrayContaining([expect.objectContaining({ path: '/timestamp', keyword: 'format' })]));
  });

  it('enforces the URI format used by module definition schemas', () => {
    const validator = new SchemaValidator();
    const schema = { type: 'object', properties: { url: { type: 'string', format: 'uri' } }, required: ['url'] };

    expect(validator.validate(schema, { url: 'https://example.test/build/1' }).valid).toBe(true);
    expect(validator.validate(schema, { url: 'not a uri' }).valid).toBe(false);
  });

  it('returns normalized errors for invalid data', () => {
    const validator = new SchemaValidator();
    const schema = {
      type: 'object',
      required: ['title'],
      properties: {
        title: { type: 'string' },
      },
    } as const;

    const result = validator.validate(schema, { title: 123 });
    expect(result.valid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.errors[0].path).toContain('/title');
  });

  it('preserves all bounded violations and explains enum values and constraints', () => {
    const validator = new SchemaValidator();
    const result = validator.validate({
      type: 'object',
      required: ['kind', 'title'],
      additionalProperties: false,
      properties: {
        kind: { type: 'string', enum: ['unit', 'security'] },
        title: { type: 'string', minLength: 3 },
      },
    }, { kind: 'unknown', extra: true, title: '' });

    expect(result.valid).toBe(false);
    expect(result.errors).toEqual(expect.arrayContaining([
      expect.objectContaining({ path: '/kind', keyword: 'enum', message: expect.stringContaining('allowed values: unit, security') }),
      expect.objectContaining({ path: '/', keyword: 'additionalProperties', message: expect.stringContaining('unsupported property: extra') }),
      expect.objectContaining({ path: '/title', keyword: 'minLength', message: expect.stringContaining('limit: 3') }),
    ]));
    expect(result.errors.length).toBe(3);
  });

  it('can clear cache and revalidate', () => {
    const validator = new SchemaValidator();
    const schema = {
      type: 'object',
      required: ['x'],
      properties: {
        x: { type: 'number' },
      },
    } as const;

    expect(validator.validate(schema, { x: 1 }).valid).toBe(true);
    validator.clearCache();
    expect(validator.validate(schema, { x: 'bad' }).valid).toBe(false);
  });

  it('compiles and enforces Draft 2020-12 schemas', () => {
    const validator = new SchemaValidator();
    const schema = {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: {
        mode: { enum: ['strict', 'relaxed'] },
        requiredWhenStrict: { type: 'string' },
      },
      required: ['mode'],
      if: { properties: { mode: { const: 'strict' } } },
      then: { required: ['requiredWhenStrict'] },
      unevaluatedProperties: false,
    } as const;

    expect(validator.validate(schema, { mode: 'strict', requiredWhenStrict: 'present' }).valid).toBe(true);
    expect(validator.validate(schema, { mode: 'strict' }).valid).toBe(false);
    expect(validator.validate(schema, { mode: 'relaxed', unexpected: true }).valid).toBe(false);
  });

  it('resolves absolute references to explicitly trusted common types', () => {
    const validator = new SchemaValidator({
      trustedSchemas: [{
        $id: 'vdb://schemas/core/common-types/test',
        $defs: { identifier: { type: 'string', minLength: 1 } },
      }],
    });
    const schema = {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      required: ['id'],
      properties: { id: { $ref: 'vdb://schemas/core/common-types/test#/$defs/identifier' } },
    };

    expect(validator.validate(schema, { id: 'stable-id' }).valid).toBe(true);
    expect(validator.validate(schema, { id: '' }).valid).toBe(false);
  });
});
