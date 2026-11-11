import type { Argv } from 'yargs';
import type { VdbCommandModule } from '../core/contracts/VdbCommandModule.js';
import type { SemanticLinkProposal } from '../core/retrieval/SemanticLinkProposalService.js';

export interface SemanticLinksReviewCommandInput { readonly proposalLogicalId: string; }
export const semanticLinksReviewCommand: VdbCommandModule<SemanticLinksReviewCommandInput, SemanticLinkProposal> = {
  apiVersion: 1,
  name: 'semantic links review', command: 'semantic links review <proposal-logical-id>',
  describe: 'Read a semantic-link proposal and its explicit review state (P5B-09)', supportsCommandFile: true,
  inputSchema: { title: 'semantic links review input', type: 'object', additionalProperties: false, required: ['proposalLogicalId'], properties: { proposalLogicalId: { type: 'string', minLength: 1 } } },
  builder(yargs: Argv): Argv { return yargs.positional('proposal-logical-id', { type: 'string', demandOption: true }); },
  parse(argv: unknown): SemanticLinksReviewCommandInput { return { proposalLogicalId: String((argv as Record<string, unknown>)['proposal-logical-id'] ?? '') }; },
  async run(input, context) { return context.semanticLinkProposals.review(input.proposalLogicalId, context.namespace); },
};