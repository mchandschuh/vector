import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { isModuleId } from '../contracts/stableIds.js';
import type { VdbDomainModule } from './domainModule.js';
import { ModuleSourceRejectedError } from './moduleErrors.js';
import { validateAgentToolDefinitions } from './agentToolDefinitions.js';
import { validateWorkflowProfileDefinitions } from './workflowProfileDefinitions.js';
import { AgentWorkDefinitionAdmission, admissionModuleFromLoadedModule } from '../agentWork/index.js';
import type { LoadedModuleSource } from './moduleIdentity.js';
import type { LoadedModule } from './moduleLoader.js';

/** Imports only a verifier-produced canonical entrypoint and validates its public manifest. */
export class NodeModuleLoader {
  async loadVerified(source: LoadedModuleSource): Promise<LoadedModule> {
    let imported: Record<string, unknown>;
    const entrypointUrl = pathToFileURL(resolve(source.canonicalSourceLocation, source.entrypoint));
    // A verified digest is also a cache key: a changed release must not reuse a prior ESM namespace.
    entrypointUrl.searchParams.set('vdb-integrity', source.sourceIntegrity ?? 'unverified');
    try { imported = await import(entrypointUrl.href) as Record<string, unknown>; }
    catch (error) { throw rejected(source, error instanceof Error ? `ESM import failed: ${error.message}` : 'ESM import failed'); }
    const module = imported.vdbDomainModule;
    if (Object.keys(imported).length !== 1 || !isDomainModule(module)) throw rejected(source, 'module must export exactly one vdbDomainModule manifest');
    validate(module, source);
    const loaded = { module, source } as LoadedModule;
    if ((module.agentWorkDefinitions?.length ?? 0) > 0) {
      try { new AgentWorkDefinitionAdmission().admit(admissionModuleFromLoadedModule(loaded)); }
      catch (error) { throw rejected(source, error instanceof Error ? error.message : 'AgentWork definition admission failed'); }
    }
    return loaded;
  }
}
function isDomainModule(value: unknown): value is VdbDomainModule { return typeof value === 'object' && value !== null && !Array.isArray(value) && 'id' in value && 'version' in value && 'apiVersion' in value && 'commands' in value && 'schemas' in value && 'relationshipDefinitions' in value; }
function validate(module: VdbDomainModule, source: LoadedModuleSource): void {
  if (module.apiVersion !== 1 || !isModuleId(module.id) || module.id !== source.moduleId || !module.version.trim() || module.version !== source.moduleVersion || !module.describe.trim() || !Array.isArray(module.commands) || !Array.isArray(module.schemas) || !Array.isArray(module.relationshipDefinitions) || (module.createCommands !== undefined && typeof module.createCommands !== 'function')) throw rejected(source, 'manifest identity or required contribution arrays are invalid');
  if (module.schemas.some((schema) => schema.moduleId !== module.id || schema.moduleVersion !== module.version) || module.relationshipDefinitions.some((definition) => definition.definition.ownerModuleId !== module.id || definition.definition.ownerModuleVersion !== module.version) || module.validators?.some((validator) => validator.moduleId !== module.id)) throw rejected(source, 'manifest contribution ownership does not match module identity');
  try { validateAgentToolDefinitions(module.agentToolDefinitions, source); } catch (error) { throw rejected(source, error instanceof Error ? error.message : 'agent tool descriptor admission failed'); }
  try { validateWorkflowProfileDefinitions(module.workflowProfileDefinitions, source); } catch (error) { throw rejected(source, error instanceof Error ? error.message : 'workflow profile definition admission failed'); }
}
function rejected(source: LoadedModuleSource, reason: string): ModuleSourceRejectedError { return new ModuleSourceRejectedError({ moduleId: source.moduleId, sourceKind: source.sourceKind, sourceLocation: source.sourceLocation, reason }); }