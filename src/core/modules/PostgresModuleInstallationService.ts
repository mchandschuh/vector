import type { Clock } from '../contracts/Clock.js';
import type { IdGenerator } from '../contracts/IdGenerator.js';
import type { StorageProvider, StorageProviderTx } from '../contracts/StorageProvider.js';
import { RelationshipDefinitionService } from '../relationships/relationshipDefinitionService.js';
import type { RelationshipDefinitionResolver } from '../relationships/relationshipDefinitionResolver.js';
import type { ModuleInstallationService, InstallModuleInput, InstallModuleResult, ModuleDiagnostic, ModuleInstallationCandidateResolver, ModuleInstallationTransitionResult, ModuleInstallationReport, ModuleValidationReport, PurgeModuleInstallationInput, TransitionModuleInstallationInput, ValidateModuleInput } from './moduleInstallation.js';
import { sameRuntimeModuleIdentity, type InstalledModule } from './moduleIdentity.js';
import type { ModuleSchemaDefinition } from './domainModule.js';
import type { RelationshipTypeDefinition } from '../relationships/relationshipDefinition.js';
import type { ModuleRegistry } from './moduleRegistry.js';
import { ModuleInstallationInUseError, ModuleIntegrityError, ModuleUnavailableError, ModuleUpgradeCompatibilityError } from './moduleErrors.js';
import { RegistryCollisionError } from '../contracts/RegistryCollisionError.js';
import { PostgresModuleInstallationRepository } from './PostgresModuleInstallationRepository.js';
import { ModuleDefinitionPreflight } from './ModuleDefinitionPreflight.js';
import { loadTrustedCoreCommonTypes, SchemaValidator } from '../schemas/SchemaValidator.js';
import { dirname } from 'node:path';
import { SchemaRevalidationService } from '../schemas/SchemaRevalidationService.js';
import { moduleInstallationFingerprint, stableJson } from './moduleInstallationFingerprint.js';
import { TemporalLifecycleService } from '../temporal/TemporalLifecycleService.js';

/** Persists a verified, already-loaded module and all relationship policy contributions in one transaction. Schema activation follows in Slice B.2. */
export class PostgresModuleInstallationService implements ModuleInstallationService {
  private readonly installations: PostgresModuleInstallationRepository;
  private readonly preflight: Pick<ModuleDefinitionPreflight, 'assertInstallable'>;
  constructor(private readonly storage: StorageProvider, private readonly registry: ModuleRegistry, private readonly ids: IdGenerator, private readonly clock: Clock, installations?: PostgresModuleInstallationRepository, preflight?: Pick<ModuleDefinitionPreflight, 'assertInstallable'>, private readonly relationshipDefinitionResolver?: RelationshipDefinitionResolver, private readonly candidates?: ModuleInstallationCandidateResolver) {
    this.installations = installations ?? new PostgresModuleInstallationRepository(storage);
    this.preflight = preflight ?? new ModuleDefinitionPreflight();
  }
  async list(namespace?: string): Promise<readonly InstalledModule[]> {
    return this.installations.list(namespace);
  }
  async listReports(namespace?: string): Promise<readonly ModuleInstallationReport[]> {
    const installs = await this.list(namespace);
    return Promise.all(installs.map((install) => this.report(install)));
  }
  async show(input: ValidateModuleInput): Promise<ModuleInstallationReport | undefined> {
    const installation = (await this.list(input.namespace)).find((candidate) => candidate.moduleId === input.moduleId);
    return installation ? this.report(installation) : undefined;
  }
  private async report(installation: InstalledModule): Promise<ModuleInstallationReport> {
    const loaded = this.registry.get(installation.moduleId);
    const expectedRuntime = installation.status === 'active';
    const identityMatchesInstallation = Boolean(loaded && sameRuntimeModuleIdentity(loaded.source, installation));
    const dependencies = await this.storage.withTransaction((tx) => this.installations.dependencies(tx, installation.installedInNamespace, installation.moduleId));
    return {
      installation,
      runtime: {
        state: !expectedRuntime ? 'not-applicable' : loaded ? 'loaded' : 'not-loaded',
        sourceVerified: Boolean(loaded),
        identityMatchesInstallation,
      },
      registration: dependencies,
    };
  }
  async install(input: InstallModuleInput): Promise<InstallModuleResult> {
    if (input.temporalTransition) new TemporalLifecycleService().assertTransitionAllowed(input.temporalTransition);
    // A declared candidate is an explicit operator request and wins over a persisted
    // runtime load only for installation. Startup routing still loads persisted rows.
    const loaded = await this.candidates?.load(input.moduleId) ?? this.registry.get(input.moduleId); if (!loaded) throw new ModuleUnavailableError({ moduleId: input.moduleId, namespace: input.namespace, operation: 'install', repairHint: 'Configure a trusted installation candidate or load and verify the module before installing it.' });
    if (input.expectedVersion && input.expectedVersion !== loaded.module.version) throw new ModuleIntegrityError({ moduleId: input.moduleId, expected: input.expectedVersion, actual: loaded.module.version });
    await this.preflight.assertInstallable(loaded);
    const schemaValidator = loaded.module.schemas.length ? new SchemaValidator({ trustedSchemas: [loadTrustedCoreCommonTypes(dirname(loaded.source.canonicalSourceLocation))] }) : new SchemaValidator();
    for (const contribution of loaded.module.schemas) schemaValidator.assertCompilable(contribution.jsonSchema as Record<string, unknown>);
    const fingerprint = moduleInstallationFingerprint(loaded, input.configuration);
    const result: InstallModuleResult = await this.storage.withTransaction(async (tx): Promise<InstallModuleResult> => {
      await this.installations.lockInstallation(tx, input.namespace, loaded.module.id);
      const current = await this.installations.find(tx, input.namespace, loaded.module.id);
      if (current?.installationFingerprint === fingerprint && current.status === 'active') {
        const installation = await this.installations.read(tx, input.namespace, loaded.module.id);
        if (!installation) throw new Error('Locked module installation disappeared before comparison completed.');
        return { installation, outcome: 'unchanged', installedSchemaLogicalIds: [], installedRelationshipDefinitionLogicalIds: [] };
      }
      const definitionService = new RelationshipDefinitionService(this.storage, this.ids, this.clock, undefined, this.relationshipDefinitionResolver);
      const revalidation = new SchemaRevalidationService(this.storage, schemaValidator);
      await this.assertRelationshipUpgradeCompatibility(tx, input.namespace, loaded.module.id, loaded.module.relationshipDefinitions.map((contribution) => contribution.definition), input.compatibilityPlan);
      const schemas = [];
      for (const contribution of loaded.module.schemas) {
        await revalidation.assertCompatibleInTransaction(tx, {
          schemaLogicalId: contribution.logicalId,
          namespace: input.namespace,
          payload: { targetLogicalType: contribution.targetLogicalType, schemaFormat: 'json-schema', schemaDialect: 'https://json-schema.org/draft/2020-12/schema', jsonSchema: contribution.jsonSchema as Record<string, unknown> },
          reportedAt: this.clock.now(),
          allowIncompatibleWithPlan: this.isExplicitCompatibilityPlan(input.compatibilityPlan),
        });
        schemas.push(await this.installSchemaContribution(tx, input.namespace, contribution, loaded.module.id, schemaValidator));
      }
      const definitions = [];
      for (const contribution of loaded.module.relationshipDefinitions) definitions.push(await definitionService.installInTransaction(tx, { namespace: input.namespace, definition: contribution.definition, installedBy: 'module-install', expectedModuleId: loaded.module.id }));
      const now = this.clock.now();
      const installation = await this.installations.upsertActive(tx, { namespace: input.namespace, installationLogicalId: current?.installationLogicalId ?? this.ids.generateLogicalId(), source: loaded.source, installationFingerprint: fingerprint, configuration: input.configuration ?? {}, installedAt: now, installedBy: 'module-install' });
      return { installation, outcome: current ? 'upgraded' : 'installed', installedSchemaLogicalIds: schemas.map((schema) => schema.logicalId), installedRelationshipDefinitionLogicalIds: definitions.map((definition) => definition.logicalId) };
    });
    if (result.installedRelationshipDefinitionLogicalIds.length) this.relationshipDefinitionResolver?.invalidate(input.namespace);
    return result;
  }

  /**
   * A policy revision may make already-persisted direct edges semantically invalid.
   * Refuse that silent reinterpretation unless the operator supplies a traceable plan.
   */
  private async assertRelationshipUpgradeCompatibility(tx: StorageProviderTx, namespace: string, moduleId: string, candidates: readonly RelationshipTypeDefinition[], plan: InstallModuleInput['compatibilityPlan']): Promise<void> {
    for (const candidate of candidates) {
      const rows = await tx.query<{ governed_count: number; active_policy: unknown }>(`SELECT count(r.relationship_id)::int AS governed_count, ard.policy AS active_policy
        FROM active_relationship_definitions ard
        LEFT JOIN relationships r ON r.namespace = ard.namespace AND r.definition_logical_id = ard.definition_logical_id
       WHERE ard.namespace = $1 AND ard.definition_logical_id = $2 AND ard.module_id = $3
       GROUP BY ard.policy`, [namespace, candidate.logicalId, moduleId]);
      const current = rows[0];
      const changed = current && stableJson(current.active_policy) !== stableJson(candidate);
      if (changed && current.governed_count > 0 && !this.isExplicitCompatibilityPlan(plan)) throw new ModuleUpgradeCompatibilityError({ moduleId, namespace, definitionLogicalId: candidate.logicalId, governedRelationshipCount: current.governed_count, repairHint: 'Provide an explicit compatibilityPlan with an approved migration or compatibility assessment before activating this policy revision.' });
    }
  }

  private isExplicitCompatibilityPlan(plan: InstallModuleInput['compatibilityPlan']): boolean {
    return Boolean(plan && plan.id.trim() && plan.approvedBy.trim() && plan.description.trim());
  }

  private async installSchemaContribution(tx: StorageProviderTx, namespace: string, contribution: ModuleSchemaDefinition, moduleId: string, schemaValidator: SchemaValidator): Promise<{ logicalId: string }> {
    if (contribution.moduleId !== moduleId) throw new Error(`Schema '${contribution.logicalId}' ownership does not match its loaded module.`);
    schemaValidator.assertCompilable(contribution.jsonSchema as Record<string, unknown>);
    const existing = await tx.query<{ current_record_id: string; latest_version: number; payload: unknown; metadata: Record<string, unknown> }>(`SELECT lr.current_record_id, lr.latest_version, rv.payload, rv.metadata FROM logical_records lr JOIN record_versions rv ON rv.record_id = lr.current_record_id AND rv.namespace = lr.namespace WHERE lr.namespace = $1 AND lr.logical_id = $2 AND lr.logical_type = 'schema'`, [namespace, contribution.logicalId]);
    const sameTarget = await tx.query<{ logical_id: string; metadata: Record<string, unknown> }>(`SELECT lr.logical_id, rv.metadata FROM logical_records lr JOIN record_versions rv ON rv.record_id = lr.current_record_id AND rv.namespace = lr.namespace WHERE lr.namespace = $1 AND lr.logical_type = 'schema' AND rv.is_current = true AND rv.payload->>'targetLogicalType' = $2`, [namespace, contribution.targetLogicalType]);
    const existingOwner = existing[0] && typeof existing[0].metadata.moduleId === 'string' ? existing[0].metadata.moduleId : undefined;
    if (existing[0] && existingOwner !== contribution.moduleId) this.rejectSchemaOwnership(namespace, contribution, existing[0].current_record_id, existingOwner, 'schema-logical-id');
    if (existing[0] && (existing[0].payload as { targetLogicalType?: unknown }).targetLogicalType !== contribution.targetLogicalType) this.rejectSchemaOwnership(namespace, contribution, existing[0].current_record_id, existingOwner, 'schema-logical-id');
    const targetIncumbent = sameTarget.find((schema) => schema.logical_id !== contribution.logicalId);
    if (targetIncumbent) this.rejectSchemaOwnership(namespace, contribution, targetIncumbent.logical_id, typeof targetIncumbent.metadata.moduleId === 'string' ? targetIncumbent.metadata.moduleId : undefined, 'schema-target-type');
    const payload = { targetLogicalType: contribution.targetLogicalType, schemaFormat: 'json-schema', schemaDialect: 'https://json-schema.org/draft/2020-12/schema', jsonSchema: contribution.jsonSchema };
    if (existing[0] && stableJson(existing[0].payload) === stableJson(payload)) return { logicalId: contribution.logicalId };
    const recordId = this.ids.generateRecordId(); const now = this.clock.now(); const version = (existing[0]?.latest_version ?? 0) + 1;
    if (existing[0]) {
      await tx.execute("UPDATE record_versions SET is_current = false, status = 'superseded' WHERE record_id = $1 AND namespace = $2", [existing[0].current_record_id, namespace]);
      await tx.execute('UPDATE logical_records SET current_record_id = $1, latest_version = $2, updated_at = $3 WHERE namespace = $4 AND logical_id = $5', [recordId, version, now, namespace, contribution.logicalId]);
    } else {
      await tx.execute("INSERT INTO logical_records (logical_id, namespace, logical_type, record_kind, current_record_id, latest_version, created_at, created_by, updated_at) VALUES ($1, $2, 'schema', 'system', $3, 1, $4, 'module-install', $4)", [contribution.logicalId, namespace, recordId, now]);
    }
    await tx.execute("INSERT INTO record_versions (record_id, logical_id, namespace, logical_type, record_kind, version, is_current, status, title, summary, content, payload, metadata, tags, evidence_mode, embedding_state, created_at, created_by, previous_version_id) VALUES ($1,$2,$3,'schema','system',$4,true,'active',$5,$6,$7,$8,$9,'{}','none-explicit','pending',$10,'module-install',$11)", [recordId, contribution.logicalId, namespace, version, contribution.title, contribution.summary, contribution.content, JSON.stringify(payload), JSON.stringify({ ...contribution.metadata, moduleId: contribution.moduleId, moduleVersion: contribution.moduleVersion, artifactPath: contribution.artifactPath, timestamp: now }), now, existing[0]?.current_record_id ?? null]);
    return { logicalId: contribution.logicalId };
  }

  private rejectSchemaOwnership(namespace: string, contribution: ModuleSchemaDefinition, incumbentKey: string, incumbentModuleId: string | undefined, kind: 'schema-logical-id' | 'schema-target-type'): never {
    throw new RegistryCollisionError({ kind, key: kind === 'schema-logical-id' ? contribution.logicalId : contribution.targetLogicalType, namespace, existing: { source: incumbentModuleId ? 'module' : 'schema', moduleId: incumbentModuleId, definitionLogicalId: incumbentKey }, candidate: { source: 'module', moduleId: contribution.moduleId, definitionLogicalId: contribution.logicalId }, policy: 'rejected', repairHint: 'Use a module-owned schema logical ID and target type not already governed by an unrelated local schema.' });
  }

  async validate(input: ValidateModuleInput): Promise<ModuleValidationReport> {
    const report = await this.show(input);
    if (!report) return { moduleId: input.moduleId, namespace: input.namespace, valid: false, checks: [{ code: 'MODULE_INSTALLATION_PRESENT', passed: false, message: 'No persisted installation exists for this namespace and module ID.' }] };
    const checks = [
      { code: 'MODULE_INSTALLATION_PRESENT', passed: true, message: 'A persisted installation projection exists.' },
      { code: 'MODULE_ACTIVE', passed: report.installation.status === 'active', message: 'The installation must be active to participate in runtime loading.' },
      { code: 'MODULE_RUNTIME_LOADED', passed: report.runtime.state === 'loaded', message: 'An active installation must be loaded into this runtime.' },
      { code: 'MODULE_SOURCE_VERIFIED', passed: report.runtime.sourceVerified, message: 'A runtime-loaded module has passed trusted source verification.' },
      { code: 'MODULE_RUNTIME_IDENTITY_MATCHES_INSTALLATION', passed: report.runtime.identityMatchesInstallation, message: 'The verified runtime identity must match the persisted installation identity and integrity.' },
    ];
    return { moduleId: input.moduleId, namespace: input.namespace, valid: checks.every((check) => check.passed), checks };
  }
  async diagnose(namespace?: string): Promise<readonly ModuleDiagnostic[]> {
    const reports = await this.listReports(namespace);
    return reports.flatMap((report): ModuleDiagnostic[] => {
      const { installation, runtime, registration } = report;
      if (installation.status !== 'active') return [{ moduleId: installation.moduleId, namespace: installation.installedInNamespace, severity: 'warning', code: 'MODULE_NOT_ACTIVE', message: `Module is ${installation.status}.`, details: { installationStatus: installation.status, repairHint: `Verify and install the module again to reactivate it, or retain this ${installation.status} installation for diagnosis.` } }];
      if (runtime.state !== 'loaded') {
        const diagnostics: ModuleDiagnostic[] = [{ moduleId: installation.moduleId, namespace: installation.installedInNamespace, severity: 'error', code: 'MODULE_UNAVAILABLE', message: 'Active persisted installation is not loaded by this runtime.', details: { repairHint: 'Verify the persisted source and integrity, then reinstall the module or mark the unavailable installation for diagnosis.' } }];
        if (registration.activeDefinitionProjections > 0) {
          diagnostics.push({
            moduleId: installation.moduleId,
            namespace: installation.installedInNamespace,
            severity: 'error',
            code: 'MODULE_POLICY_OWNER_UNAVAILABLE',
            message: 'Active relationship policy projections are owned by an unavailable runtime module.',
            details: {
              activeDefinitionProjections: registration.activeDefinitionProjections,
              repairHint: 'Retain this installation for policy provenance and restore a verified runtime owner before changing governed policy state.',
            },
          });
        }
        return diagnostics;
      }
      if (!runtime.identityMatchesInstallation) return [{ moduleId: installation.moduleId, namespace: installation.installedInNamespace, severity: 'error', code: 'MODULE_RUNTIME_IDENTITY_MISMATCH', message: 'Loaded runtime identity differs from the persisted installation.', details: { repairHint: 'Reinstall the verified runtime source so persisted provenance and executable identity match.' } }];
      return [];
    });
  }
  async transitionStatus(input: TransitionModuleInstallationInput): Promise<ModuleInstallationTransitionResult> {
    if (input.moduleId === 'core') throw new ModuleUnavailableError({ moduleId: input.moduleId, namespace: input.namespace, operation: 'write', repairHint: 'The protected core module cannot be disabled or marked unavailable.' });
    return this.storage.withTransaction(async (tx) => {
      const transition = await this.installations.transitionStatus(tx, input.namespace, input.moduleId, input.targetStatus, this.clock.now());
      if (!transition) throw new ModuleUnavailableError({ moduleId: input.moduleId, namespace: input.namespace, operation: 'write', repairHint: 'Install the module before changing its lifecycle status.' });
      return { installation: transition.installation, outcome: transition.changed ? 'changed' : 'unchanged' };
    });
  }
  async purge(input: PurgeModuleInstallationInput): Promise<void> {
    if (input.moduleId === 'core') throw new ModuleUnavailableError({ moduleId: input.moduleId, namespace: input.namespace, operation: 'write', repairHint: 'The protected core module cannot be purged.' });
    await this.storage.withTransaction(async (tx) => {
      const current = await this.installations.find(tx, input.namespace, input.moduleId);
      if (!current) throw new ModuleUnavailableError({ moduleId: input.moduleId, namespace: input.namespace, operation: 'write', repairHint: 'The module installation does not exist.' });
      const dependencies = await this.installations.dependencies(tx, input.namespace, input.moduleId);
      if (Object.values(dependencies).some((count) => count > 0)) throw new ModuleInstallationInUseError({ moduleId: input.moduleId, namespace: input.namespace, dependencies, repairHint: 'Retain the disabled or unavailable installation while governed data depends on it.' });
      await this.installations.purge(tx, input.namespace, input.moduleId);
    });
  }
}
