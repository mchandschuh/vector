import { describe, expect, it } from 'vitest';
import { createQuestionPlanningCommands } from '../../src/QuestionPlanningCommands.mjs';

describe('P9-29 question planning command', () => {
  it('registers a distinct closed command-file-compatible surface', () => { const [command] = createQuestionPlanningCommands(); expect(command).toMatchObject({ name: 'sdlc clarification plan', command: 'sdlc clarification plan', supportsCommandFile: true }); expect(command.inputSchema.additionalProperties).toBe(false); });
  it('delegates pure planning without persistence', async () => { const [command] = createQuestionPlanningCommands(); await expect(command.run({ candidates: [], existingQuestions: [], budget: { maxQuestions: 1, maxBatchSize: 1 } }, { records: { create: async () => { throw new Error('must not persist'); } } })).resolves.toMatchObject({ status: 'planned', authoritative: false, persisted: false, createsQuestions: false }); });
});