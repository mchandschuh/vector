import type { Argv } from 'yargs';
import type { VdbCommandModule } from '../core/contracts/VdbCommandModule.js';
import type { VdbCommandContext } from '../core/contracts/VdbCommandContext.js';
import {
  EmbeddingReconciliation,
  type EmbeddingReconciliationResult,
} from '../core/embeddings/EmbeddingReconciliation.js';

export interface EmbeddingsReconcileInput {
  readonly namespaces?: readonly string[];
  readonly allRecords?: boolean;
  readonly allRecordVersions?: boolean;
}

export type EmbeddingsReconcileResult = EmbeddingReconciliationResult;

export const embeddingsReconcileCommand: VdbCommandModule<EmbeddingsReconcileInput, EmbeddingsReconcileResult> = {
  apiVersion: 1,
  name: 'embeddings reconcile',
  command: 'embeddings reconcile',
  describe: 'Detect and transactionally repair missing, stale, failed, and contradictory embeddings',
  authorityClass: 'maintenance',
  examples: [
    'vector embeddings reconcile --namespace janus --json',
    'vector embeddings reconcile --all-records --all-record-versions --json',
    'vector embeddings reconcile --dry-run --namespace janus --json',
  ],
  supportsCommandFile: true,
  inputSchema: {
    title: 'embeddings reconcile input',
    type: 'object',
    additionalProperties: false,
    properties: {
      namespaces: { type: 'array', items: { type: 'string', minLength: 1 }, uniqueItems: true },
      allRecords: { type: 'boolean' },
      allRecordVersions: { type: 'boolean' },
    },
  },

  builder(yargs: Argv): Argv {
    return yargs
      .option('namespace', {
        type: 'array',
        string: true,
        description: 'Namespace(s) to reconcile (repeatable). Default: all namespaces.',
      })
      .option('all-records', {
        type: 'boolean',
        default: false,
        description: 'Include system and internal records; default policy is user/imported only.',
      })
      .option('all-record-versions', {
        type: 'boolean',
        default: false,
        description: 'Inspect all record versions instead of current versions only.',
      });
  },

  parse(argv: unknown): EmbeddingsReconcileInput {
    const args = argv as Record<string, unknown>;
    const raw = args.namespace;
    const values = Array.isArray(raw)
      ? raw.filter((value): value is string => typeof value === 'string')
      : typeof raw === 'string' ? [raw] : [];
    const namespaces = Array.from(new Set(values.map((value) => value.trim()).filter(Boolean)));
    return {
      namespaces: namespaces.length > 0 ? namespaces : undefined,
      allRecords: args['all-records'] === true,
      allRecordVersions: args['all-record-versions'] === true,
    };
  },

  async run(input: EmbeddingsReconcileInput, context: VdbCommandContext): Promise<EmbeddingsReconcileResult> {
    return new EmbeddingReconciliation({ storage: context.storage, embeddings: context.embeddings }).reconcile({
      namespaces: input.namespaces,
      allRecords: input.allRecords,
      allRecordVersions: input.allRecordVersions,
      dryRun: context.dryRun,
    });
  },
};