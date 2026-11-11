import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const moduleRoot = dirname(fileURLToPath(import.meta.url));
const moduleId = 'personal';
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

export const vdbDomainModule = {
  apiVersion: 1,
  id: moduleId,
  version,
  describe: 'Normalized personal knowledge record vocabulary.',
  commands: [],
  schemas,
  relationshipDefinitions: [],
};