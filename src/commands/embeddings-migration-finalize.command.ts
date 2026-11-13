import type { Argv } from 'yargs';
import type { VdbCommandModule } from '../core/contracts/VdbCommandModule.js';

export interface EmbeddingsMigrationFinalizeInput { readonly namespaces?: readonly string[]; }
export interface EmbeddingsMigrationFinalizeResult { readonly namespaces: readonly string[]; readonly discarded: number; readonly dryRun: boolean; }

/** Explicit P5B-10 cutover: old vectors remain searchable until this operator action. */
export const embeddingsMigrationFinalizeCommand: VdbCommandModule<EmbeddingsMigrationFinalizeInput, EmbeddingsMigrationFinalizeResult> = {
  apiVersion: 1, name: 'embeddings migration finalize', command: 'embeddings migration finalize',
  describe: 'Discard retained prior embedding vectors after an operator evaluation window (P5B-10)', authorityClass: 'admin',
  supportsCommandFile: true,
  inputSchema: { title: 'embeddings migration finalize input', type: 'object', additionalProperties: false, properties: { namespaces: { type: 'array', items: { type: 'string', minLength: 1 } } } },
  builder(yargs: Argv): Argv { return yargs.option('namespace', { type: 'array', string: true, description: 'Namespaces to finalize (repeatable); default all.' }); },
  parse(argv: unknown): EmbeddingsMigrationFinalizeInput { const value = (argv as Record<string, unknown>).namespace; const namespaces = Array.isArray(value) ? Array.from(new Set(value.filter((item): item is string => typeof item === 'string' && item.trim() !== '').map((item) => item.trim()))) : typeof value === 'string' && value.trim() ? [value.trim()] : []; return { namespaces: namespaces.length ? namespaces : undefined }; },
  async run(input, context) {
    const namespaces = input.namespaces ?? [];
    const clause = namespaces.length ? 'AND namespace = ANY($1::text[])' : '';
    const params = namespaces.length ? [namespaces] : [];
    if (context.dryRun) { const rows = await context.storage.query<{ n: number }>(`SELECT COUNT(*)::int AS n FROM record_versions WHERE prior_embedding IS NOT NULL ${clause}`, params); return { namespaces, discarded: rows[0]?.n ?? 0, dryRun: true }; }
    const discarded = await context.storage.execute(`UPDATE record_versions SET prior_embedding = NULL, prior_embedding_provider = NULL, prior_embedding_model = NULL, prior_embedding_dimensions = NULL, prior_embedding_text_hash = NULL, prior_embedded_at = NULL WHERE prior_embedding IS NOT NULL ${clause}`, params);
    return { namespaces, discarded, dryRun: false };
  },
};