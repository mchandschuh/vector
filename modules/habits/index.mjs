import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHabitCommands } from './src/HabitCommands.mjs';

const moduleRoot = dirname(fileURLToPath(import.meta.url));
const moduleId = 'habits';
const version = '1.0.0';
const catalog = JSON.parse(readFileSync(join(moduleRoot, 'module-catalog.json'), 'utf8'));
const enabled = catalog.definitions.filter((entry) => /^phase-[1-9][0-9]*-enabled$/.test(entry.installStatus));
const artifact = (entry) => JSON.parse(readFileSync(join(moduleRoot, entry.artifact), 'utf8'));

const schemas = enabled
  .filter((entry) => entry.kind === 'record')
  .map((entry) => {
    const definition = artifact(entry);
    return {
      logicalId: definition.logicalId,
      targetLogicalType: definition.payload.targetLogicalType,
      title: definition.title,
      summary: definition.summary,
      content: definition.content,
      jsonSchema: definition.payload.jsonSchema,
      artifactPath: entry.artifact,
      moduleId,
      moduleVersion: version,
      metadata: definition.metadata ?? {},
    };
  });

const relationshipDefinitions = enabled
  .filter((entry) => entry.kind === 'relationship')
  .map((entry) => {
    const definition = artifact(entry);
    return {
      definition: {
        logicalId: definition.logicalId,
        ...definition.payload,
        ownerModuleId: moduleId,
        ownerModuleVersion: version,
      },
      artifactPath: entry.artifact,
    };
  });

export const vdbDomainModule = {
  apiVersion: 1,
  id: moduleId,
  version,
  describe: 'Lightweight Atomic Habits definitions, inferred scores, and free-text observations.',
  commands: [],
  createCommands: () => createHabitCommands(),
  schemas,
  relationshipDefinitions,
};