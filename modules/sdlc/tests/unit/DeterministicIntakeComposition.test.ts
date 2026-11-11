import { describe, expect, it } from 'vitest';
import { createBoundedIntakeCommands } from '../../src/BoundedIntakeCommands.mjs';
import { createProductBoundaryCommands } from '../../src/ProductBoundaryCommands.mjs';
import { createPlanningIssueAssumptionCommands } from '../../src/PlanningIssueAssumptionCommands.mjs';

describe('P9-09 deterministic intake composition command surface', () => {
  it('exposes the exact closed command-file-capable public façades', () => {
    const commands = [
      ...createBoundedIntakeCommands(),
      ...createProductBoundaryCommands(),
      ...createPlanningIssueAssumptionCommands(),
    ];

    expect(commands.map((command) => command.name)).toEqual([
      'sdlc intake',
      'sdlc boundary update',
      'sdlc assumption apply',
      'sdlc assumption review',
    ]);
    expect(commands.every((command) => command.supportsCommandFile === true)).toBe(true);
    expect(commands.every((command) => command.inputSchema.additionalProperties === false)).toBe(true);
  });
});