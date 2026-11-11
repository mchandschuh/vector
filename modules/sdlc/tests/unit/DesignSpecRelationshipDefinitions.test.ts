import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const definition = (name: string) => JSON.parse(readFileSync(fileURLToPath(new URL(`../../schemas/definitions/relationships/sdlc-relationship-${name}.definition.json`, import.meta.url)), 'utf8')).payload;

describe('P9-60 design-spec relationship governance', () => {
  it('uses feature containment with existing structural invalidation policy', () => {
    const value = definition('contains');
    expect(value.source.allowedLogicalTypes).toContain('feature');
    expect(value.target.allowedLogicalTypes).toContain('design-spec');
    expect(value).toMatchObject({ category: 'logical', storageMode: 'direct', carryPolicy: 'untilInvalidated' });
    expect(value.source.allowedLogicalTypes).not.toContain('design-spec');
  });

  it('uses requirement/decision constraints with explicit revalidation', () => {
    const value = definition('constrains');
    expect(value.source.allowedLogicalTypes).toEqual(expect.arrayContaining(['requirement', 'decision']));
    expect(value.target.allowedLogicalTypes).toContain('design-spec');
    expect(value).toMatchObject({ category: 'logical', storageMode: 'direct', carryPolicy: 'revalidate' });
  });

  it('allows only explicit design-brief derivation from design-spec with no carry', () => {
    const value = definition('derived-from');
    expect(value.source.allowedLogicalTypes).toContain('design-brief');
    expect(value.target.allowedLogicalTypes).toContain('design-spec');
    expect(value).toMatchObject({ category: 'evidentiary', storageMode: 'asserted', carryPolicy: 'never' });
    expect(value.source.allowedLogicalTypes).not.toContain('design-spec');
    expect(value.target.allowedLogicalTypes).not.toContain('design-brief');
  });
});