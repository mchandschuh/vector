import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const fixture = new URL('../../fixtures/modules/temporal-portability/index.mjs', import.meta.url);
const coreRoots = [new URL('../../../src/core/temporal/', import.meta.url), new URL('../../../src/core/storage/RecordService.ts', import.meta.url)];

async function files(root: URL): Promise<URL[]> {
  if (root.pathname.endsWith('.ts')) return [root];
  const entries = await readdir(root, { withFileTypes: true });
  return (await Promise.all(entries.map(async (entry) => files(new URL(entry.name, root))))).flat();
}

describe('synthetic temporal portability fixture', () => {
  it('declares a complete non-SDLC module with generic contribution slots and all carry policies', async () => {
    const module = (await import(fixture.href)).vdbDomainModule;
    expect(module).toMatchObject({ id: 'temporal-portability-audit', version: '1.0.0' });
    expect(module.schemas).toHaveLength(0);
    expect(module.commands).toHaveLength(1);
    expect(module.validators).toHaveLength(1);
    expect(module.auditProviders).toHaveLength(1);
    expect(module.relationshipDefinitions.map((entry: { definition: { carryPolicy: string } }) => entry.definition.carryPolicy)).toEqual(['always', 'untilInvalidated', 'revalidate', 'recompute', 'never']);
    expect(module.relationshipDefinitions.every((entry: { definition: { ownerModuleId: string; ownerModuleVersion: string } }) => entry.definition.ownerModuleId === module.id && entry.definition.ownerModuleVersion === module.version)).toBe(true);
  });

  it('keeps production temporal core free of synthetic module and predicate branches', async () => {
    const production = await Promise.all((await Promise.all(coreRoots.map(files))).flat().map((file) => readFile(file, 'utf8')));
    expect(production.join('\n')).not.toMatch(/temporal-portability-audit|portableAlways|portableUntil|portableRevalidate|portableRecompute|portableNever/);
  });

  it('keeps persisted audit installations pointed at the checked-in standard module root rather than a deleted temporary copy', async () => {
    const audit = await readFile(join(process.cwd(), 'scripts/test/temporal_portability_test.js'), 'utf8');
    const standardFixture = join(process.cwd(), 'modules', 'temporal-portability-audit', 'index.mjs');
    expect(audit).toContain("const moduleDir = join(root, 'modules', moduleId)");
    expect(audit).not.toContain("join(workspace, 'modules')");
    await expect(readFile(standardFixture, 'utf8')).resolves.toContain("const moduleId = 'temporal-portability-audit'");
    expect(audit).toContain('persisted installation retains the checked-in standard-root fixture source');
  });
});