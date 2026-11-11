import { describe, expect, it } from 'vitest';
import { buildVectorHealth } from '../../../src/server/health.js';

const base = { enabled: true, running: true, stopping: false, concurrency: 1, cadenceMs: 1000, activeWorkers: 0, queueDepth: 2, lastRunAt: null, lastError: null, lastSummary: null };

describe('Vector health projection', () => {
  it('reports readiness and bounded operational facts without credentials', () => {
    const result = buildVectorHealth({ databaseConfigured: true, loadedModules: 2, embedding: base });
    expect(result).toMatchObject({ status: 'ok', live: true, ready: true, degraded: false, facts: { database: { configured: true }, modules: { loaded: 2 }, queue: { depth: 2 }, workers: { state: 'not-configured' } } });
    expect(JSON.stringify(result)).not.toContain('password');
    expect(JSON.stringify(result)).not.toContain('apiKey');
  });

  it('keeps the process live while reporting degraded state', () => {
    const result = buildVectorHealth({ databaseConfigured: true, loadedModules: 0, embedding: { ...base, lastError: 'bounded failure' } });
    expect(result).toMatchObject({ status: 'degraded', live: true, ready: false, degraded: true, facts: { embedding: { lastError: 'bounded failure' } } });
  });

  it('reports externally supervised workers distinctly from an unconfigured worker runtime', () => {
    const result = buildVectorHealth({ databaseConfigured: true, loadedModules: 0, externalWorkersConfigured: true, embedding: base });
    expect(result.facts.workers).toEqual({ state: 'external', active: 0 });
    expect(JSON.stringify(result)).not.toContain('password');
  });
});