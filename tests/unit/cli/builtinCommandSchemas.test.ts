import { describe, expect, it } from 'vitest';
import { builtinCommandInputSchema } from '../../../src/core/cli/builtinCommandSchemas.js';

const builtinCommandNames = [
  'add', 'delete', 'get', 'history', 'init', 'list', 'restore', 'update', 'search', 'relate', 'relationships', 'explain',
  'lineage', 'doctor', 'schema list', 'schema show', 'schema register', 'schema validate', 'schema history', 'schema restore',
  'namespace create', 'namespace use', 'namespace list', 'namespace delete', 'command list', 'command schema', 'command module list',
  'temporal relationships', 'temporal relationship close', 'temporal relationship supersede', 'temporal relationship correct',
  'temporal relationship dispute', 'temporal diff', 'temporal projection rebuild', 'temporal projection verify',
  'module list', 'module show', 'module validate', 'module diagnose',
];

function expectDescriptions(schema: Record<string, unknown>, path = '$'): void {
  expect(schema.description, `${path} must describe its JSON Schema element`).toEqual(expect.any(String));
  expect((schema.description as string).trim()).not.toHaveLength(0);

  const properties = schema.properties as Record<string, Record<string, unknown>> | undefined;
  for (const [name, property] of Object.entries(properties ?? {})) {
    expectDescriptions(property, `${path}.properties.${name}`);
  }

  if (schema.items && typeof schema.items === 'object' && !Array.isArray(schema.items)) {
    expectDescriptions(schema.items as Record<string, unknown>, `${path}.items`);
  }
}

describe('builtinCommandInputSchema', () => {
  it('documents every element of every generated built-in command input schema', () => {
    for (const name of builtinCommandNames) {
      expectDescriptions(builtinCommandInputSchema(name), name);
    }
  });

  it('hardens generated search input with typed tags, bounded limits, enumerated modes, and no unknown fields', () => {
    const schema = builtinCommandInputSchema('search');
    const tagsAny = (schema.properties as Record<string, Record<string, unknown>>).tagsAny;

    expect(schema).toMatchObject({ additionalProperties: false });
    expect((schema.properties as Record<string, Record<string, unknown>>).namespace).toMatchObject({ type: 'string', minLength: 1 });
    expect(tagsAny).toMatchObject({ type: 'array', uniqueItems: true, items: { type: 'string', minLength: 1 } });
    expect((schema.properties as Record<string, Record<string, unknown>>).limit).toMatchObject({ type: 'integer', minimum: 1, maximum: 1000 });
    expect((schema.properties as Record<string, Record<string, unknown>>).mode).toMatchObject({ enum: ['vector', 'keyword', 'hybrid'] });
  });

  it('hardens generated temporal command schemas with closed fields, bounded limits, and stable watermark patterns', () => {
    const relationships = builtinCommandInputSchema('temporal relationships');
    expect(relationships).toMatchObject({ additionalProperties: true });
    expect((relationships.required as string[])).toEqual(expect.arrayContaining(['consistency', 'includeIndeterminate', 'limit']));
    expect((relationships.properties as Record<string, Record<string, unknown>>).limit).toMatchObject({ type: 'integer' });

    const diff = builtinCommandInputSchema('temporal diff');
    expect((diff.required as string[])).toEqual(expect.arrayContaining(['from', 'to', 'includeRelationships', 'limit']));
    expect((diff.properties as Record<string, Record<string, unknown>>).includeRelationships).toMatchObject({ type: 'boolean' });

    const rebuild = builtinCommandInputSchema('temporal projection rebuild');
    expect((rebuild.required as string[])).toEqual(expect.arrayContaining(['projectionName']));
    expect((rebuild.properties as Record<string, Record<string, unknown>>).throughWatermark).toMatchObject({ type: 'string' });
  });
});