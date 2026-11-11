import type { Argv } from 'yargs';
import type { VdbCommandModule } from '../core/contracts/VdbCommandModule.js';
import type { AcceptedSemanticLinkProposal } from '../core/retrieval/SemanticLinkProposalService.js';

export interface SemanticLinksAcceptCommandInput { readonly proposalLogicalId: string; readonly actorId: string; readonly actorKind: 'human' | 'agent' | 'service'; }
export const semanticLinksAcceptCommand: VdbCommandModule<SemanticLinksAcceptCommandInput, AcceptedSemanticLinkProposal> = {
  apiVersion: 1,
  name: 'semantic links accept', command: 'semantic links accept <proposal-logical-id>',
  describe: 'Explicitly accept a semantic-link proposal and create its governed assertion (P5B-09)', supportsCommandFile: true,
  inputSchema: { title: 'semantic links accept input', type: 'object', additionalProperties: false, required: ['proposalLogicalId', 'actorId', 'actorKind'], properties: { proposalLogicalId: { type: 'string', minLength: 1 }, actorId: { type: 'string', minLength: 1 }, actorKind: { type: 'string', enum: ['human', 'agent', 'service'] } } },
  builder(yargs: Argv): Argv { return yargs.positional('proposal-logical-id', { type: 'string', demandOption: true }).option('actor-id', { type: 'string', default: 'cli' }).option('actor-kind', { type: 'string', choices: ['human', 'agent', 'service'] as const, default: 'human' }); },
  parse(argv: unknown): SemanticLinksAcceptCommandInput { const a = argv as Record<string, unknown>; return { proposalLogicalId: String(a['proposal-logical-id'] ?? ''), actorId: String(a['actor-id'] ?? 'cli'), actorKind: a['actor-kind'] === 'agent' || a['actor-kind'] === 'service' ? a['actor-kind'] : 'human' }; },
  async run(input, context) { return context.semanticLinkProposals.accept(input.proposalLogicalId, context.namespace, { kind: input.actorKind, id: input.actorId }, { dryRun: context.dryRun }); },
};