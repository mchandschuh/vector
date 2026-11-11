import type { Argv } from 'yargs';
import type { VdbCommandModule } from '../core/contracts/VdbCommandModule.js';
import type { ProposeSemanticLinkInput, SemanticLinkProposal } from '../core/retrieval/SemanticLinkProposalService.js';

export interface SemanticLinksProposeCommandInput extends Omit<ProposeSemanticLinkInput, 'namespace' | 'actor'> { readonly actorId: string; }

export const semanticLinksProposeCommand: VdbCommandModule<SemanticLinksProposeCommandInput, SemanticLinkProposal> = {
  apiVersion: 1,
  name: 'semantic links propose', command: 'semantic links propose',
  describe: 'Create an operator-triggered semantic-link proposal without creating a relationship (P5B-09)',
  examples: ['vector semantic links propose --source-id decision-a --target-id decision-b --predicate relatedTo --threshold 0.85'],
  supportsCommandFile: true,
  inputSchema: { title: 'semantic links propose input', type: 'object', additionalProperties: false, required: ['sourceLogicalId', 'targetLogicalId', 'predicate', 'category', 'threshold', 'actorId'], properties: { sourceLogicalId: { type: 'string', minLength: 1 }, targetLogicalId: { type: 'string', minLength: 1 }, predicate: { type: 'string', minLength: 1 }, category: { type: 'string', enum: ['logical', 'evidentiary'] }, threshold: { type: 'number', minimum: 0, maximum: 1 }, actorId: { type: 'string', minLength: 1 } } },
  builder(yargs: Argv): Argv { return yargs.option('source-id', { type: 'string', demandOption: true }).option('target-id', { type: 'string', demandOption: true }).option('predicate', { type: 'string', demandOption: true }).option('category', { type: 'string', choices: ['logical', 'evidentiary'] as const, default: 'logical' }).option('threshold', { type: 'number', demandOption: true }).option('actor-id', { type: 'string', default: 'cli' }); },
  parse(argv: unknown): SemanticLinksProposeCommandInput { const a = argv as Record<string, unknown>; return { sourceLogicalId: String(a['source-id'] ?? ''), targetLogicalId: String(a['target-id'] ?? ''), predicate: String(a.predicate ?? ''), category: a.category === 'evidentiary' ? 'evidentiary' : 'logical', threshold: Number(a.threshold), actorId: String(a['actor-id'] ?? 'cli') }; },
  async run(input, context) { return context.semanticLinkProposals.propose({ ...input, namespace: context.namespace, actor: { kind: 'agent', id: input.actorId } }, { dryRun: context.dryRun }); },
};