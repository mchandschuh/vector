import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { SchemaValidator } from '../../../../src/core/schemas/SchemaValidator.js';
import { ProductBoundaryLifecycleService } from '../../src/ProductBoundaryLifecycleService.mjs';
import { createProductBoundaryCommands } from '../../src/ProductBoundaryCommands.mjs';

const namespace = 'team';
const ref = (logicalId: string, version = 1) => ({ namespace, logicalId, recordId: `${logicalId}-v${version}`, version });
const boundary = (exclusions = [{ id: 'cloud-sync', description: 'Cloud synchronization is outside v1.' }], repositoryDisposition = { state: 'unbound' }) => ({ intendedUsers: [{ id: 'household', description: 'One household using the product.' }], desiredOutcome: { statement: 'Plan meals.', observableResult: 'A household member can view a weekly plan.' }, v1Inclusions: [{ id: 'weekly-plan', description: 'Create a weekly plan.' }], explicitExclusions: exclusions, authority: { kind: 'human', id: 'product-owner' }, repositoryDisposition });
const input = (overrides: Record<string, unknown> = {}) => ({ logicalId: 'product.product', expectedVersion: 1, sourceIdempotencyKey: 'boundary-1', authority: { kind: 'human', id: 'product-owner' }, sourceRefs: [ref('intention')], productBoundary: boundary(), ...overrides });
const current = (overrides: Record<string, unknown> = {}) => ({ namespace, logicalId: 'product.product', logicalType: 'product', recordId: 'product.product-v1', version: 1, currentVersion: 1, currentRecordId: 'product.product-v1', payload: { kind: 'digital', status: 'draft', productBoundary: boundary(), extensions: { 'sdlc.product-intention': { sourceRefs: [ref('intention')] } } }, ...overrides });

describe('ProductBoundaryLifecycleService', () => {
  it('creates an immutable product successor while retaining exclusions and exact source refs', async () => {
    const updated = { recordId: 'product.product-v2', version: 2 };
    const records = { get: vi.fn(async () => current()), update: vi.fn(async () => updated) };
    const result = await new ProductBoundaryLifecycleService(records).update(input({ productBoundary: boundary([{ id: 'cloud-sync', description: 'Cloud synchronization remains outside v1.' }, { id: 'multi-tenant', description: 'Multiple households are outside v1.' }]) }), { namespace });
    expect(result).toMatchObject({ status: 'created', persisted: true, record: { logicalId: 'product.product', version: 2 } });
    expect(records.update).toHaveBeenCalledOnce();
    expect(records.update.mock.calls[0][1]).toMatchObject({ expectedVersion: 1, changeReason: 'product boundary successor' });
    expect(records.update.mock.calls[0][1].payload.productBoundary.explicitExclusions).toHaveLength(2);
    expect(records.update.mock.calls[0][1].payload.extensions['sdlc.product-boundary-lifecycle'].sourceRefs).toEqual([ref('intention')]);
  });

  it('rejects a legacy feature product-boundary record without mutation', async () => {
    const update = vi.fn();
    const records = { get: vi.fn(async () => ({ ...current(), logicalType: 'feature' })), update };
    await expect(new ProductBoundaryLifecycleService(records).update(input(), { namespace })).rejects.toMatchObject({ code: 'SDLC_PRODUCT_BOUNDARY_TYPE_INVALID' });
    expect(update).not.toHaveBeenCalled();
  });

  it('persists one exact same-namespace repository and branch without changing repo-independent facts', async () => {
    const updated = { recordId: 'feature.product-v2', version: 2 };
    const next = boundary([{ id: 'cloud-sync', description: 'Cloud synchronization remains outside v1.' }], { state: 'bound', repository: ref('repository'), branch: 'main' });
    const records = { get: vi.fn(async () => current()), update: vi.fn(async (_id, { payload }: any) => { expect(payload.productBoundary.desiredOutcome).toEqual(current().payload.productBoundary.desiredOutcome); expect(payload.productBoundary.repositoryDisposition).toEqual(next.repositoryDisposition); return updated; }) };
    await expect(new ProductBoundaryLifecycleService(records).update(input({ productBoundary: next }), { namespace })).resolves.toMatchObject({ status: 'created', record: { version: 2 } });
    expect(records.update).toHaveBeenCalledOnce();
  });

  it('rejects malformed and cross-namespace binding before any successor mutation', async () => {
    for (const disposition of [
      { state: 'unbound', repository: ref('repository') },
      { state: 'bound', repository: ref('repository') },
      { state: 'bound', repository: { ...ref('repository'), namespace: 'other-team' }, branch: 'main' },
      { state: 'bound', repository: { ...ref('repository'), version: 0 }, branch: 'main' },
    ]) {
      const update = vi.fn();
      const records = { get: vi.fn(async () => current()), update };
      await expect(new ProductBoundaryLifecycleService(records).update(input({ productBoundary: boundary(undefined, disposition) }), { namespace })).rejects.toMatchObject({ code: 'SDLC_PRODUCT_BOUNDARY_REPOSITORY_BINDING_INVALID' });
      expect(update).not.toHaveBeenCalled();
    }
  });

  it('rejects agent or service authority before binding mutation', async () => {
    for (const authority of [{ kind: 'agent', id: 'planner' }, { kind: 'service', id: 'automation' }]) {
      const update = vi.fn();
      const records = { get: vi.fn(async () => current()), update };
      await expect(new ProductBoundaryLifecycleService(records).update(input({ authority, productBoundary: boundary(undefined, { state: 'bound', repository: ref('repository'), branch: 'main' }) }), { namespace })).rejects.toMatchObject({ code: 'SDLC_PRODUCT_BOUNDARY_AUTHORITY_INVALID' });
      expect(update).not.toHaveBeenCalled();
    }
  });

  it('replays the same source request without writing even when the current version is newer', async () => {
    const first = input();
    const service = new ProductBoundaryLifecycleService({ get: vi.fn(async () => current({ version: 2, currentVersion: 2, currentRecordId: 'feature.product-v2', payload: { ...current().payload, extensions: { 'sdlc.product-boundary-lifecycle': { sourceIdempotencyKey: 'boundary-1', boundaryDigest: digestFor(first) } } } })), update: vi.fn() });
    const result = await service.update(first, { namespace });
    expect(result.status).toBe('unchanged');
    expect(service.records.update).not.toHaveBeenCalled();
  });

  it('rejects stale CAS without mutation and preserves the current version', async () => {
    const update = vi.fn();
    const records = { get: vi.fn(async () => current({ version: 2, currentVersion: 2, currentRecordId: 'feature.product-v2' })), update };
    await expect(new ProductBoundaryLifecycleService(records).update(input(), { namespace })).rejects.toMatchObject({ code: 'SDLC_PRODUCT_BOUNDARY_VERSION_CONFLICT' });
    expect(update).not.toHaveBeenCalled();
  });

  it('rejects changed content under the same source key without mutation', async () => {
    const original = input();
    const records = { get: vi.fn(async () => current({ payload: { ...current().payload, extensions: { 'sdlc.product-boundary-lifecycle': { sourceIdempotencyKey: original.sourceIdempotencyKey, boundaryDigest: digestFor(original) } } } })), update: vi.fn() };
    await expect(new ProductBoundaryLifecycleService(records).update({ ...original, productBoundary: boundary([{ id: 'cloud-sync', description: 'Changed exclusion.' }]) }, { namespace })).rejects.toMatchObject({ code: 'SDLC_PRODUCT_BOUNDARY_IDEMPOTENCY_CONFLICT' });
    expect(records.update).not.toHaveBeenCalled();
  });

  it('exposes a closed command-file-capable lifecycle command', () => {
    const [command] = createProductBoundaryCommands();
    expect(command).toMatchObject({ name: 'sdlc boundary update', command: 'sdlc boundary update', supportsCommandFile: true });
    expect(command.inputSchema.additionalProperties).toBe(false);
    expect(command.inputSchema.required).toContain('sourceRefs');
    const validator = new SchemaValidator();
    expect(validator.validate(command.inputSchema, input({ productBoundary: boundary(undefined, { state: 'bound', repository: ref('repository'), branch: 'main' }) })).valid).toBe(true);
    expect(validator.validate(command.inputSchema, input({ productBoundary: boundary(undefined, { state: 'unbound', branch: 'main' }) })).valid).toBe(false);
    expect(validator.validate(command.inputSchema, input({ productBoundary: boundary(undefined, { state: 'bound', repository: ref('repository') }) })).valid).toBe(false);
    expect(validator.validate(command.inputSchema, input({ authority: { kind: 'agent', id: 'planner' } })).valid).toBe(false);
  });
});

function digestFor(value: any): string {
  const json = (item: any): string => item === null || ['boolean', 'number', 'string'].includes(typeof item) ? JSON.stringify(item) : Array.isArray(item) ? `[${item.map(json).join(',')}]` : `{${Object.entries(item).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => `${JSON.stringify(key)}:${json(child)}`).join(',')}}`;
  return `sha256:${createHash('sha256').update(json({ logicalId: value.logicalId, expectedVersion: value.expectedVersion, productBoundary: value.productBoundary, authority: value.authority, sourceRefs: value.sourceRefs })).digest('hex')}`;
}