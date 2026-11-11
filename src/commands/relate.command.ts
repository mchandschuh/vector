/**
 * vector relate command
 *
 * Manages relationships between records.
 */

import type { Argv } from 'yargs';
import type { VdbCommandModule } from '../core/contracts/VdbCommandModule.js';
import type { VdbCommandContext } from '../core/contracts/VdbCommandContext.js';
import type { Relationship } from '../core/storage/RelationshipService.js';
import { ValidationError } from '../core/storage/RecordService.js';
import type { DomainViolation } from '../core/relationships/validation.js';
import { relationshipDetails, type RelationshipDetails } from './relationshipViews.js';
import type { GovernedMutationReceipt } from '../core/relationships/RelationshipMutationCoordinator.js';


/**
 * Parsed input for the relate command.
 */
export interface RelateInput {
  fromId?: string;
  toId?: string;
  type?: string;
  category?: string;
  reason?: string;
  list?: boolean;
  incoming?: boolean;
  outgoing?: boolean;
}

/**
 * Result returned by the relate command.
 */
export interface RelateResult {
  action: 'create' | 'list';
  relationships?: Relationship[];
  created?: RelationshipDetails;
  message?: string;
  warnings?: readonly DomainViolation[];
  definition?: { logicalId: string; namespace: string; version: number; source: string; moduleId: string };
  receipt?: GovernedMutationReceipt;
}

/**
 * The vector `relate` command module.
 */
export const relateCommand: VdbCommandModule<RelateInput, RelateResult> = {
  apiVersion: 1,
  name: 'relate',
  command: 'relate [from-id] [to-id]',
  describe: 'Manage relationships between records',
  examples: [
    'vector relate log_abc log_123 --type parent --category lineage',
    'vector relate log_abc --list',
    'vector relate log_abc --incoming',
    'vector relate log_abc --outgoing',
  ],
  supportsCommandFile: true,

  builder(yargs: Argv): Argv {
    return yargs
      .positional('from-id', {
        type: 'string',
        description: 'Source record ID',
      })
      .positional('to-id', {
        type: 'string',
        description: 'Target record ID',
      })
      .option('type', {
        alias: 't',
        type: 'string',
        description: 'Relationship type (e.g., parent, child, references)',
        default: 'related',
      })
      .option('category', {
        alias: 'c',
        type: 'string',
        description: 'Relationship category: logical or evidentiary (lineage is system-managed version provenance)',
        default: 'logical',
        choices: ['logical', 'evidentiary', 'lineage'],
      })
      .option('reason', {
        type: 'string',
        description: 'Reason for the relationship',
      })
      .option('list', {
        alias: 'l',
        type: 'boolean',
        description: 'List all relationships for a record',
        default: false,
      })
      .option('incoming', {
        type: 'boolean',
        description: 'Show incoming relationships (where record is target)',
        default: false,
      })
      .option('outgoing', {
        type: 'boolean',
        description: 'Show outgoing relationships (where record is source)',
        default: false,
      })
      .check((argv) => {
        const args = argv as Record<string, unknown>;
        const hasListOptions = args.list || args.incoming || args.outgoing;
        const hasIds = args['from-id'] && args['to-id'];
        
        if (!hasListOptions && !hasIds) {
          throw new Error('Either provide from-id and to-id, or use --list, --incoming, or --outgoing');
        }
        return true;
      });
  },

  parse(argv: unknown): RelateInput {
    const args = argv as {
      'from-id'?: string;
      'to-id'?: string;
      type?: string;
      category?: string;
      reason?: string;
      list?: boolean;
      incoming?: boolean;
      outgoing?: boolean;
    };
    return {
      fromId: args['from-id'],
      toId: args['to-id'],
      type: args.type,
      category: args.category,
      reason: args.reason,
      list: args.list,
      incoming: args.incoming,
      outgoing: args.outgoing,
    };
  },

  async run(input: RelateInput, context: VdbCommandContext): Promise<RelateResult> {
    const { relationships: relationshipService } = context;

    if (!relationshipService) {
      throw new Error('Relationship service not available');
    }

    // List relationships
    if (input.list || input.incoming || input.outgoing) {
      const recordId = input.fromId;
      if (!recordId) {
        throw new Error('Record ID required for listing relationships');
      }

      let rels: Relationship[];
      if (input.incoming) {
        rels = await relationshipService.listIncoming(recordId, context.namespace);
      } else if (input.outgoing) {
        rels = await relationshipService.listOutgoing(recordId, context.namespace);
      } else {
        rels = await relationshipService.listByRecord(recordId, context.namespace);
      }

      return {
        action: 'list',
        relationships: rels,
      };
    }

    // Create relationship through the governed transaction coordinator.
    if (input.fromId && input.toId) {
      if (input.fromId === input.toId) throw new ValidationError('Self-relationships are not allowed');
      const category = (input.category as 'logical' | 'evidentiary' | 'lineage') || 'logical';
      if (category === 'lineage') throw new ValidationError('Lineage relationships are system-managed and anchored to immutable record versions');
      if (!context.relationshipMutations) throw new Error('Governed relationship mutation service not available');
      const result = await context.relationshipMutations.create({ namespace: context.namespace, fromLogicalId: input.fromId, toLogicalId: input.toId, predicate: input.type || 'related', category, actorId: 'cli', reason: input.reason, dryRun: context.dryRun });
      return { action: 'create', created: relationshipDetails(result.relationship), warnings: result.violations.filter((violation) => violation.severity === 'warning'), definition: { logicalId: result.definition.source.definitionLogicalId, namespace: result.definition.source.namespace, version: result.definition.source.definitionVersion, source: result.definition.source.kind, moduleId: result.definition.source.moduleId }, receipt: result.receipt, message: `Created ${result.relationship.category} relationship: ${result.relationship.relationshipId}` };
    }

    throw new Error('Invalid command usage');
  },
};