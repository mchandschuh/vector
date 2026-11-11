import type { LoadedModule } from './moduleLoader.js';

/**
 * Deterministic desired-installation state. This intentionally excludes volatile
 * verification timestamps and discovery labels while retaining every source,
 * contribution, and operator configuration value that changes activation meaning.
 */
export function moduleInstallationFingerprint(loaded: LoadedModule, configuration: Readonly<Record<string, unknown>> | undefined): string {
  return stableJson({
    source: {
      moduleId: loaded.source.moduleId,
      moduleVersion: loaded.source.moduleVersion,
      sourceKind: loaded.source.sourceKind,
      sourceLocation: loaded.source.sourceLocation,
      canonicalSourceLocation: loaded.source.canonicalSourceLocation,
      entrypoint: loaded.source.entrypoint,
      sourceIntegrity: loaded.source.sourceIntegrity,
      apiVersion: loaded.source.apiVersion,
    },
    schemas: [...loaded.module.schemas].map((schema) => ({
      logicalId: schema.logicalId, targetLogicalType: schema.targetLogicalType,
      title: schema.title, summary: schema.summary, content: schema.content,
      jsonSchema: schema.jsonSchema, artifactPath: schema.artifactPath,
      moduleId: schema.moduleId, moduleVersion: schema.moduleVersion, metadata: schema.metadata,
    })).sort((left, right) => left.logicalId.localeCompare(right.logicalId)),
    relationshipDefinitions: [...loaded.module.relationshipDefinitions].map((contribution) => ({ artifactPath: contribution.artifactPath, definition: contribution.definition }))
      .sort((left, right) => `${left.definition.logicalId}:${left.artifactPath}`.localeCompare(`${right.definition.logicalId}:${right.artifactPath}`)),
    configuration: configuration ?? {},
  });
}

export function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const object = value as Record<string, unknown>;
    return `{${Object.keys(object).sort().map((key) => `${JSON.stringify(key)}:${stableJson(object[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}