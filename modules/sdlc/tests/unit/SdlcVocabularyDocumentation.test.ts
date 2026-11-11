import { readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readModuleCatalog } from '../../../../src/core/schemas/ModuleCatalog.js';

const moduleRoot = join(process.cwd(), 'modules', 'sdlc');
const catalogPath = join(moduleRoot, 'module-catalog.json');
const documentationPath = join(moduleRoot, 'vocabulary.md');

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

describe('SDLC vocabulary documentation coverage', () => {
  it('documents every catalogued record and relationship with synchronized status and artifact links', async () => {
    const catalog = await readModuleCatalog(catalogPath);
    const documentation = await readFile(documentationPath, 'utf8');
    const recordDefinitions = catalog.definitions.filter((entry) => entry.kind === 'record');
    const relationshipDefinitions = catalog.definitions.filter((entry) => entry.kind === 'relationship');
    const recordSections = new Map<string, string>();
    const headings = [...documentation.matchAll(/^### `([^`]+)`$/gm)];
    for (let index = 0; index < headings.length; index += 1) {
      const heading = headings[index];
      const start = (heading.index ?? 0) + heading[0].length;
      const end = headings[index + 1]?.index ?? documentation.length;
      recordSections.set(heading[1], documentation.slice(start, end));
    }

    expect(recordSections.size).toBe(recordDefinitions.length);
    expect(recordDefinitions.map((entry) => entry.logicalType).sort()).toEqual([...recordSections.keys()].sort());

    for (const entry of recordDefinitions) {
      const section = recordSections.get(entry.logicalType);
      expect(section, `missing documentation section for record '${entry.logicalType}'`).toBeDefined();
      expect(section).toContain(`**Status:** \`${entry.installStatus}\`.`);
      expect(documentation).toContain(`./${entry.artifact}`);
    }

    expect(documentation).toMatch(/complete 44-predicate\s+SDLC relationship inventory/);
    for (const entry of relationshipDefinitions) {
      const predicate = escapeRegExp(entry.predicate!);
      const row = new RegExp('^\\| `'+predicate+'` \\| ([^|]+) \\|', 'm').exec(documentation);
      expect(row, `missing documentation row for relationship '${entry.predicate}'`).toBeTruthy();
      expect(row?.[1].trim()).toBe(entry.installStatus);
      expect(documentation).toContain(`./${entry.artifact}`);
    }
  });

  it('keeps the record index synchronized with catalogued record artifacts', async () => {
    const catalog = await readModuleCatalog(catalogPath);
    const documentation = await readFile(documentationPath, 'utf8');
    const recordDefinitions = catalog.definitions.filter((entry) => entry.kind === 'record');

    for (const entry of recordDefinitions) {
      const artifactName = basename(entry.artifact!);
      const indexRow = new RegExp('^\\| `'+escapeRegExp(entry.logicalType!)+'` \\| ([^|]+) \\|', 'm').exec(documentation);
      expect(indexRow, `missing coverage-index row for record '${entry.logicalType}'`).toBeTruthy();
      const documentedStatus = indexRow?.[1].trim().toLowerCase();
      const expectedStatus = entry.installStatus === 'future-reserved'
        ? 'reserved'
        : entry.installStatus!.replace(/-enabled$/, '').replace('-', ' ');
      expect(documentedStatus).toBe(expectedStatus);
      expect(documentation).toContain(`sdlc-record-${artifactName.replace(/^sdlc-record-/, '').replace(/\.definition\.json$/, '')}.definition.json`);
    }
  });

  it('documents the aggregate feature boundary and planning-review decisions', async () => {
    const documentation = await readFile(documentationPath, 'utf8');
    expect(documentation).toContain('feature --contains--> requirement');
    expect(documentation).toContain('legacy optional `payload.productBoundary` field');
    expect(documentation).toContain('`reviewOf` is an immutable observation edge');
    expect(documentation).toContain('`design-spec`');
    expect(documentation).toContain('`planned-commit`');
  });
});