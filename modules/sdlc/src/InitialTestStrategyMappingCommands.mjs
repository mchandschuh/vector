import { evaluateInitialTestStrategyMapping } from './InitialTestStrategyMappingContract.mjs';

export function createInitialTestStrategyMappingCommands() {
  return [{
    apiVersion: 1,
    name: 'sdlc test-strategy map evaluate',
    command: 'sdlc test-strategy map evaluate',
    describe: 'Evaluate exact planned test-strategy mappings without executing, persisting, or accepting evidence',
    supportsCommandFile: true,
    inputSchema: { title: 'Initial test-strategy mapping evaluation input', type: 'object', additionalProperties: false, required: ['requirement', 'obligations', 'mappings'], properties: { requirement: { type: 'object' }, obligations: { type: 'array' }, mappings: { type: 'array' } } },
    builder: (yargs) => yargs.option('input', { type: 'string', demandOption: true }),
    parse: (argv) => JSON.parse(String(argv.input)),
    run: async (input, context) => evaluateInitialTestStrategyMapping(input, recordView(context?.records, context?.namespace)),
  }];
}

function recordView(records, namespace) {
  if (!records?.getHistory) return null;
  const exact = async (ref) => {
    try {
      const history = await records.getHistory(ref.logicalId, ref.namespace);
      const row = history.find((value) => value.recordId === ref.recordId && value.version === ref.version);
      return row ? decorate(row) : null;
    } catch { return null; }
  };
  return {
    getExact: exact,
    getCurrent: async (logicalId, scopedNamespace) => {
      try {
        const history = await records.getHistory(logicalId, scopedNamespace ?? namespace);
        const row = history.find((value) => value.isCurrent);
        return row ? decorate(row) : null;
      } catch { return null; }
    },
  };
}

function decorate(record) { return Object.freeze({ ref: Object.freeze({ namespace: record.namespace, logicalId: record.logicalId, recordId: record.recordId, version: record.version }), logicalType: record.logicalType, payload: record.payload ?? {} }); }