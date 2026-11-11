/** Source kinds accepted by the Phase 1 trusted-module boundary. */
import type { InstalledModuleProjectionId, ModuleId } from '../contracts/stableIds.js';
import { isModuleId } from '../contracts/stableIds.js';

export const MODULE_SOURCE_KINDS = ['local-path', 'package'] as const;
export type ModuleSourceKind = (typeof MODULE_SOURCE_KINDS)[number];

/** Durable lifecycle state for an installed domain module. */
export const MODULE_INSTALLATION_STATUSES = ['active', 'disabled', 'unavailable'] as const;
export type ModuleInstallationStatus = (typeof MODULE_INSTALLATION_STATUSES)[number];

export interface RuntimeModuleIdentity {
  readonly moduleId: ModuleId;
  readonly moduleVersion: string;
  readonly sourceKind: ModuleSourceKind;
  readonly canonicalSourceLocation: string;
  readonly entrypoint: string;
  readonly sourceIntegrity?: string;
  readonly apiVersion: 1;
}

/** A source accepted by trust verification; this contract never imports it. */
export interface LoadedModuleSource extends RuntimeModuleIdentity {
  readonly sourceLocation: string;
  readonly verifiedAt: string;
  readonly discovery: 'bootstrap-configured' | 'persisted-installation';
}

export interface InstalledModule extends InstalledModuleProjectionId {
  /** Stable logical identity of this namespace/module installation across revisions. */
  readonly installationLogicalId: string;
  readonly moduleVersion: string;
  readonly sourceKind: ModuleSourceKind;
  readonly sourceLocation: string;
  /** Verified source location used in the executable runtime identity fingerprint. */
  readonly canonicalSourceLocation: string;
  readonly entrypoint: string;
  readonly sourceIntegrity?: string;
  readonly apiVersion: 1;
  readonly installedInNamespace: string;
  readonly installationRecordId?: string;
  readonly installedAt: string;
  readonly installedBy: string;
  readonly status: ModuleInstallationStatus;
  readonly configuration?: Readonly<Record<string, unknown>>;
}

export function isModuleSourceKind(value: unknown): value is ModuleSourceKind {
  return typeof value === 'string' && (MODULE_SOURCE_KINDS as readonly string[]).includes(value);
}

export function isModuleInstallationStatus(value: unknown): value is ModuleInstallationStatus {
  return typeof value === 'string' && (MODULE_INSTALLATION_STATUSES as readonly string[]).includes(value);
}

/** Verifies the durable protocol identity before registry or persistence use. */
export function hasValidModuleIdentity(identity: Pick<RuntimeModuleIdentity, 'moduleId' | 'moduleVersion' | 'entrypoint'>): boolean {
  return isModuleId(identity.moduleId) && identity.moduleVersion.trim().length > 0 && identity.entrypoint.trim().length > 0;
}

/** A stable comparison key; empty integrity is intentionally distinct from absent integrity. */
export function runtimeModuleIdentityFingerprint(identity: RuntimeModuleIdentity): string {
  return JSON.stringify([
    identity.moduleId,
    identity.moduleVersion,
    identity.sourceKind,
    identity.canonicalSourceLocation,
    identity.entrypoint,
    identity.sourceIntegrity === undefined ? null : identity.sourceIntegrity,
    identity.apiVersion,
  ]);
}

export function sameRuntimeModuleIdentity(left: RuntimeModuleIdentity, right: RuntimeModuleIdentity): boolean {
  return runtimeModuleIdentityFingerprint(left) === runtimeModuleIdentityFingerprint(right);
}

/** Disabled/unavailable installations are diagnostic data, not executable runtime dependencies. */
export function activeRuntimeModuleIdentity(installation: InstalledModule): RuntimeModuleIdentity | undefined {
  if (installation.status !== 'active') return undefined;
  return {
    moduleId: installation.moduleId,
    moduleVersion: installation.moduleVersion,
    sourceKind: installation.sourceKind,
    canonicalSourceLocation: installation.canonicalSourceLocation,
    entrypoint: installation.entrypoint,
    sourceIntegrity: installation.sourceIntegrity,
    apiVersion: installation.apiVersion,
  };
}
