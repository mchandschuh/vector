/**
 * vdb Configuration Types
 */

export interface VdbConfig {
  database: DatabaseConfig;
  embedding: EmbeddingConfig;
  logging: LoggingConfig;
  modules: ModuleRuntimeConfig;
}

export interface DatabaseConfig {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
  ssl?: boolean;
}

export interface EmbeddingConfig {
  provider: 'openrouter' | 'openai' | 'local';
  model: string;
  apiKey?: string;
  baseUrl?: string;
  dimensions?: number;
}

export interface LoggingConfig {
  level: 'debug' | 'info' | 'warn' | 'error';
  format: 'json' | 'text';
}

import type { DeclaredModuleSource } from '../modules/moduleSourceVerifier.js';

/** Execution policy for trusted domain-module sources. It authorizes no source by default. */
export interface ModuleRuntimeConfig {
  /** Absolute, normalized roots from which the later verifier may load local modules. */
  trustedLocalRoots: readonly string[];
  /** Whether the later verifier may consider package specifiers at all. */
  allowPackageResolution: boolean;
  /** Whether a declared integrity value is required before executable loading. */
  requiredIntegrity: boolean;
  /** Explicit operator-declared installation candidates. They are verified only when installed. */
  installCandidates: readonly DeclaredModuleSource[];
}

export interface VdbResolvedConfig extends VdbConfig {
  resolvedAt: Date;
  cwd: string;
}

export const DEFAULT_CONFIG: Partial<VdbConfig> = {
  database: {
    host: 'localhost',
    port: 5432,
    database: 'vdb',
    user: 'postgres',
    password: '',
    ssl: false
  },
  embedding: {
    provider: 'openrouter',
    model: 'openai/text-embedding-3-small',
    dimensions: 1536
  },
  logging: {
    level: 'info',
    format: 'text'
  },
  modules: {
    trustedLocalRoots: [],
    allowPackageResolution: false,
    requiredIntegrity: true,
    installCandidates: [],
  }
};