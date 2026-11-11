import { productDesignStrategyReadyInputSchema, normalizeProductDesignStrategyReadyInput } from './ProductDesignStrategyReadyContract.mjs';
import { ProductDesignStrategyReadyService } from './ProductDesignStrategyReadyService.mjs';

export function createProductDesignStrategyReadyCommands() {
  return [{
    apiVersion: 1,
    name: 'sdlc design strategy ready',
    command: 'sdlc design strategy ready',
    describe: 'Evaluate exact current architecture and design inputs without persistence or downstream authority',
    supportsCommandFile: true,
    inputSchema: productDesignStrategyReadyInputSchema,
    builder: (yargs) => yargs.option('input', { type: 'string', demandOption: true }),
    parse: (argv) => JSON.parse(String(argv.input)),
    run: async (input, context) => new ProductDesignStrategyReadyService(context.records, context.relationships).evaluate(normalizeProductDesignStrategyReadyInput(input)),
  }];
}