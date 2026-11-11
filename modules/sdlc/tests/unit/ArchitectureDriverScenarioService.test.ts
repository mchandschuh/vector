import { describe, expect, it, vi } from 'vitest';
import {
  ArchitectureDriverScenarioError,
  ArchitectureDriverScenarioService,
  architectureDriverScenarioInputSchema,
  validateArchitectureDriverScenario,
} from '../../src/ArchitectureDriverScenarioService.mjs';

const namespace = 'team';
const ref = (logicalId: string, version = 1, recordId = `${logicalId}-v${version}`, logicalType = 'requirement') => ({ namespace, logicalId, recordId, version, logicalType });
const driver = (id: string, source = ref('requirement.local')) => ({
  id,
  title: `${id} driver`,
  qualityKind: 'quality',
  sources: [{ kind: source.logicalType === 'planning-issue' ? 'risk' : 'requirement', ref: { namespace: source.namespace, logicalId: source.logicalId, recordId: source.recordId, version: source.version } }],
  scenario: {
    stimulusContext: 'A user operates with intermittent connectivity.',
    affectedBehaviorQuality: 'Local operation and recoverable persistence.',
    response: 'The system remains usable and recovers without data loss.',
    assumptions: ['The dataset remains small in the first release.'],
    measurementGaps: ['The acceptable recovery interval is not yet measured.'],
  },
});

function record(source: ReturnType<typeof ref>) {
  return { namespace: source.namespace, logicalId: source.logicalId, currentRecordId: source.recordId, currentVersion: source.version, logicalType: source.logicalType, payload: source.logicalType === 'decision' ? { kind: 'architecture', status: 'proposed' } : {} };
}

function fixture() {
  const decision = record(ref('decision.architecture', 1, 'decision.architecture-v1', 'decision'));
  const requirement = record(ref('requirement.local'));
  const risk = record(ref('risk.privacy', 1, 'risk.privacy-v1', 'planning-issue'));
  const records = new Map([['decision.architecture', decision], ['requirement.local', requirement], ['risk.privacy', risk]]);
  const facade = {
    get: vi.fn(async (logicalId: string) => {
      const value = records.get(logicalId);
      if (!value) throw Object.assign(new Error('not found'), { code: 'NOT_FOUND' });
      return value;
    }),
    update: vi.fn(async (logicalId: string, input: { payload: Record<string, unknown> }) => {
      const current = records.get(logicalId)!;
      const updated = { ...current, currentRecordId: `${logicalId}-v2`, currentVersion: 2, payload: input.payload };
      records.set(logicalId, updated);
      return updated;
    }),
  };
  return { service: new ArchitectureDriverScenarioService(facade), records: facade, decision, requirement, risk };
}

const input = (overrides: Record<string, unknown> = {}) => ({
  decisionRef: { namespace, logicalId: 'decision.architecture', recordId: 'decision.architecture-v1', version: 1 },
  sourceIdempotencyKey: 'drivers-1',
  drivers: [driver('DRV-local-first')],
  ...overrides,
});

describe('P9-55 architecture-driver scenario structure', () => {
  it('exposes a closed JSON contract and validates without authority or technology selection', () => {
    expect(architectureDriverScenarioInputSchema.additionalProperties).toBe(false);
    const result = validateArchitectureDriverScenario(input(), { namespace });
    expect(result).toMatchObject({ status: 'valid', persisted: false, authoritative: false, selectsTechnology: false, ready: false });
    expect(result.digest).toMatch(/^sha256:[0-9a-f]{64}$/u);
    expect(result.drivers[0].scenario.measurementGaps).toEqual(['The acceptable recovery interval is not yet measured.']);
    expect(() => validateArchitectureDriverScenario({ ...input(), selectedTechnology: 'sqlite' }, { namespace })).toThrowError(expect.objectContaining({ reasonCode: 'UNKNOWN_FIELD' }));
  });

  it('supports quality, risk, privacy, durability, and performance-shaped drivers without options', () => {
    const risk = ref('risk.privacy', 1, 'risk.privacy-v1', 'planning-issue');
    const result = validateArchitectureDriverScenario(input({ drivers: [driver('DRV-privacy', risk), driver('DRV-performance', ref('requirement.local'))] }), { namespace });
    expect(result.drivers.map((entry) => entry.id)).toEqual(['DRV-performance', 'DRV-privacy']);
    expect(result.drivers.find((entry) => entry.id === 'DRV-privacy')?.sources[0].kind).toBe('risk');
  });

  it('persists through generic records, replays exactly, and rejects changed content', async () => {
    const { service, records } = fixture();
    const first = await service.apply(input(), { namespace });
    expect(first).toMatchObject({ status: 'created', persisted: true, authoritative: false, selectsTechnology: false, decision: { version: 2 } });
    expect(records.update).toHaveBeenCalledOnce();

    const updatedDecision = { ...first.decision, logicalType: 'decision', payload: records.update.mock.calls[0][1].payload };
    const originalRequirement = fixture().requirement;
    records.get.mockImplementation(async (logicalId: string) => logicalId === 'decision.architecture' ? updatedDecision : originalRequirement);
    const replayInput = input({ decisionRef: { namespace, logicalId: 'decision.architecture', recordId: 'decision.architecture-v2', version: 2 } });
    await expect(service.apply(replayInput, { namespace })).resolves.toMatchObject({ status: 'unchanged', replayed: true });
    await expect(service.apply({ ...replayInput, drivers: [driver('DRV-changed')] }, { namespace })).rejects.toMatchObject({ reasonCode: 'IDEMPOTENCY_CONFLICT' });
    expect(records.update).toHaveBeenCalledOnce();
  });

  it('rejects stale sources before mutation and preserves state', async () => {
    const { service, records, requirement } = fixture();
    records.get.mockImplementation(async (logicalId: string) => logicalId === 'requirement.local' ? { ...requirement, currentRecordId: 'requirement.local-v2', currentVersion: 2 } : logicalId === 'decision.architecture' ? fixture().decision : (() => { throw Object.assign(new Error('not found'), { code: 'NOT_FOUND' }); })());
    await expect(service.apply(input(), { namespace })).rejects.toMatchObject({ reasonCode: 'SOURCE_STALE' });
    expect(records.update).not.toHaveBeenCalled();
  });

  it('marks only source-dependent evaluations stale', async () => {
    const { service, records } = fixture();
    const first = await service.apply(input({ drivers: [driver('DRV-local'), driver('DRV-risk', ref('risk.privacy', 1, 'risk.privacy-v1', 'planning-issue'))] }), { namespace });
    const storedDrivers = first.drivers;
    records.get.mockImplementation(async (logicalId: string) => {
      if (logicalId === 'decision.architecture') return { logicalId, namespace, currentRecordId: 'decision.architecture-v2', currentVersion: 2, logicalType: 'decision', payload: {} };
      if (logicalId === 'requirement.local') return { logicalId, namespace, currentRecordId: 'requirement.local-v2', currentVersion: 2, logicalType: 'requirement', payload: {} };
      if (logicalId === 'risk.privacy') return { logicalId, namespace, currentRecordId: 'risk.privacy-v1', currentVersion: 1, logicalType: 'planning-issue', payload: {} };
      throw Object.assign(new Error('not found'), { code: 'NOT_FOUND' });
    });
    const evaluated = await service.evaluate(input().decisionRef, storedDrivers);
    expect(evaluated.evaluations).toEqual(expect.arrayContaining([
      expect.objectContaining({ driverId: 'DRV-local', status: 'stale' }),
      expect.objectContaining({ driverId: 'DRV-risk', status: 'current' }),
    ]));
  });

  it('rejects non-decision and missing source records without mutation', async () => {
    const { service, records } = fixture();
    records.get.mockImplementation(async (logicalId: string) => logicalId === 'decision.architecture' ? { ...fixture().decision, logicalType: 'feature' } : (() => { throw Object.assign(new Error('not found'), { code: 'NOT_FOUND' }); })());
    await expect(service.apply(input(), { namespace })).rejects.toBeInstanceOf(ArchitectureDriverScenarioError);
    expect(records.update).not.toHaveBeenCalled();
  });
});