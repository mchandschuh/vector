/**
 * vdb search command
 *
 * Searches records using vector, keyword, or hybrid search.
 * Default is vector (semantic) search.
 */

import type { Argv } from 'yargs';
import type { VdbCommandModule } from '../core/contracts/VdbCommandModule.js';
import type { VdbCommandContext } from '../core/contracts/VdbCommandContext.js';
import type { VectorSearchHit, KeywordSearchHit, HybridSearchHit } from '../core/contracts/SearchProvider.js';
import { CommandInputValidationError } from '../core/cli/commandInputValidation.js';
import { builtinCommandInputSchema } from '../core/cli/builtinCommandSchemas.js';

/**
 * Parsed input for the search command.
 */
export interface SearchInput {
  query: string;
  namespace?: string;
  logicalType?: string;
  tagsAny?: string[];
  tagsAll?: string[];
  limit?: number;
  mode: 'vector' | 'keyword' | 'hybrid';
  vectorSource?: 'automatic' | 'current' | 'prior';
}

/**
 * Result returned by the search command.
 */
export interface SearchResult {
  hits: Array<{
    logicalId: string;
    namespace: string;
    logicalType: string;
    title: string;
    summary: string | null;
    score: number;
  }>;
  mode: string;
  total: number;
}

/**
 * The vdb `search` command module.
 */
export const searchCommand: VdbCommandModule<SearchInput, SearchResult> = {
  apiVersion: 1,
  name: 'search',
  command: 'search <query>',
  describe: 'Search records using vector, keyword, or hybrid search',
  examples: [
    'vector search "my search query"',
    'vector search "query" --hybrid --limit 10',
  ],
  supportsCommandFile: true,
  inputSchema: builtinCommandInputSchema('search'),

  builder(yargs: Argv): Argv {
    return yargs
      .positional('query', {
        type: 'string',
        description: 'Search query text',
        demandOption: 'Query is required',
      })
      .option('namespace', {
        alias: 'n',
        type: 'string',
        description: 'Namespace to search within (defaults to VDB_NAMESPACE or default)',
      })
      .option('type', {
        alias: 't',
        type: 'string',
        description: 'Filter by logical type (e.g., decision, note)',
      })
      .option('tags-any', {
        type: 'array',
        string: true,
        description: 'Return records containing at least one of these tags',
      })
      .option('tags-all', {
        type: 'array',
        string: true,
        description: 'Return records containing every one of these tags',
      })
      .option('limit', {
        alias: 'l',
        type: 'number',
        description: 'Maximum number of results',
        default: 10,
      })
      .option('keyword', {
        type: 'boolean',
        description: 'Use keyword search instead of vector search',
        default: false,
      })
      .option('hybrid', {
        type: 'boolean',
        description: 'Use hybrid search (vector + keyword)',
        default: false,
      })
      .option('vector-source', {
        type: 'string',
        choices: ['automatic', 'current', 'prior'] as const,
        description: 'Select replacement, retained-prior, or automatic migration vector source',
      });
  },

  parse(argv: unknown): SearchInput {
    const args = argv as {
      query?: string;
      namespace?: string;
      type?: string;
      tagsAny?: string[];
      tagsAll?: string[];
      limit?: number;
      mode?: 'vector' | 'keyword' | 'hybrid';
      keyword?: boolean;
      hybrid?: boolean;
      vectorSource?: 'automatic' | 'current' | 'prior';
      'vector-source'?: 'automatic' | 'current' | 'prior';
      [key: string]: unknown;
    };

    // Yargs retains aliases alongside canonical option names. They are transport
    // fields, not normalized command input, so accept them before returning the
    // closed schema shape below.
    const allowed = new Set(['query', 'namespace', 'n', 'type', 't', 'tags-any', 'tagsAny', 'tags-all', 'tagsAll', 'limit', 'l', 'mode', 'keyword', 'hybrid', 'vector-source', 'vectorSource', '$0', '_', 'json', 'dry-run', 'dryRun', 'verbose', 'V', 'command-file', 'commandFile', 'db-host', 'dbHost', 'db-port', 'dbPort', 'db-name', 'dbName', 'db-user', 'dbUser', 'db-password', 'dbPassword', 'db-ssl', 'dbSsl', 'no-db-ssl']);
    const unknownFields = Object.keys(args).filter((key) => !allowed.has(key));
    if (unknownFields.length) {
      throw new CommandInputValidationError('search', unknownFields.map((field) => ({ path: `/${field}`, keyword: 'additionalProperties', message: 'must NOT have additional properties' })));
    }

    let mode: 'vector' | 'keyword' | 'hybrid' = args.mode ?? 'vector';
    if (args.keyword) mode = 'keyword';
    else if (args.hybrid) mode = 'hybrid';

    return {
      query: args.query || '',
      namespace: args.namespace,
      logicalType: args.type,
      tagsAny: args.tagsAny,
      tagsAll: args.tagsAll,
      limit: args.limit,
      mode,
      vectorSource: args.vectorSource ?? args['vector-source'],
    };
  },

  async run(input: SearchInput, context: VdbCommandContext): Promise<SearchResult> {
    const { search, dryRun } = context;
    const namespace = input.namespace || context.namespace;

    if (dryRun) {
      return {
        hits: [],
        mode: input.mode,
        total: 0,
      };
    }

    const limit = input.limit || 10;

    if (input.mode === 'keyword') {
      const hits = await search.keywordSearch({
        query: input.query,
          namespace,
        logicalTypes: input.logicalType ? [input.logicalType] : undefined,
          tagsAny: input.tagsAny,
          tagsAll: input.tagsAll,
        limit,
      });

      return {
        hits: hits.map((h: KeywordSearchHit) => ({
          logicalId: h.logicalId,
          namespace: h.namespace,
          logicalType: h.logicalType,
          title: h.title,
          summary: h.summary,
          score: h.score,
        })),
        mode: 'keyword',
        total: hits.length,
      };
    }

    if (input.mode === 'hybrid') {
      const hits = await search.hybridSearch!({
        query: input.query,
          namespace,
        logicalTypes: input.logicalType ? [input.logicalType] : undefined,
          tagsAny: input.tagsAny,
          tagsAll: input.tagsAll,
        limit,
      });

      return {
        hits: hits.map((h: HybridSearchHit) => ({
          logicalId: h.logicalId,
          namespace: h.namespace,
          logicalType: h.logicalType,
          title: h.title,
          summary: h.summary,
          score: h.score,
        })),
        mode: 'hybrid',
        total: hits.length,
      };
    }

    // Vector search (default) - pass query string, provider handles embedding
    const hits = await search.vectorSearch({
      query: input.query,
      namespace,
      logicalTypes: input.logicalType ? [input.logicalType] : undefined,
      tagsAny: input.tagsAny,
      tagsAll: input.tagsAll,
      limit,
      vectorSource: input.vectorSource,
    });

    return {
      hits: hits.map((h: VectorSearchHit) => ({
        logicalId: h.logicalId,
        namespace: h.namespace,
        logicalType: h.logicalType,
        title: h.title,
        summary: h.summary,
        score: h.score,
      })),
      mode: 'vector',
      total: hits.length,
    };
  },
};