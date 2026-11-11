import { describe, expect, it } from 'vitest';
import { createArchitectureDecisionFinalizationCommands } from '../../src/ArchitectureDecisionFinalizationCommands.mjs';
import { createArchitectureDecisionProposalCommands } from '../../src/ArchitectureDecisionProposalCommands.mjs';
import { createArchitectureDriverScenarioCommands } from '../../src/ArchitectureDriverScenarioCommands.mjs';
import { createDetailedDesignCommands } from '../../src/DetailedDesignCommands.mjs';
import { createDesignObligationProposalCommands } from '../../src/DesignObligationProposalCommands.mjs';
import { createProductDesignStrategyReadyCommands } from '../../src/ProductDesignStrategyReadyCommands.mjs';

describe('P9-66 architecture/system-design fixture matrix', () => {
  it('exposes the complete supported public command chain as closed command-file routes', () => {
    const commands = [
      ...createArchitectureDriverScenarioCommands(),
      ...createArchitectureDecisionProposalCommands(),
      ...createArchitectureDecisionFinalizationCommands(),
      ...createDetailedDesignCommands(),
      ...createDesignObligationProposalCommands(),
      ...createProductDesignStrategyReadyCommands(),
    ];
    expect(commands.map((command) => command.name)).toEqual([
      'sdlc architecture drivers apply',
      'sdlc architecture decision proposals apply',
      'sdlc architecture decision finalize',
      'sdlc design detailed apply',
      'sdlc design obligations apply',
      'sdlc design strategy ready',
    ]);
    for (const command of commands) {
      expect(command.supportsCommandFile, command.name).toBe(true);
      expect(command.inputSchema.additionalProperties, command.name).toBe(false);
    }
  });

  it('keeps fixture concerns separate from downstream authority', () => {
    const [command] = createProductDesignStrategyReadyCommands();
    expect(command.describe).toContain('without persistence or downstream authority');
    expect(command.inputSchema.required).toEqual(['productRef']);
  });
});