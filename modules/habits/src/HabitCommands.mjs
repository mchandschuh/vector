import {
  assertLogicalId,
  assertNonEmpty,
  currentVersion,
  parseScorePatch,
  requireHabit,
  relationshipOperation,
  scorePayload,
} from './commandSupport.mjs';

const COMMAND_SCHEMA = (title, required, properties) => ({
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title,
  description: `Normalized input for ${title}.`,
  type: 'object',
  additionalProperties: false,
  required,
  properties,
});

const text = (description) => ({ type: 'string', minLength: 1, description });

export const habitsAddCommandSchema = COMMAND_SCHEMA('habits add command', ['habitId', 'title', 'objective', 'cue', 'craving', 'response', 'reward'], {
  habitId: text('Stable logical identifier assigned to the new habit.'),
  title: text('Human-readable habit title.'),
  objective: text('Desired life direction or outcome of the habit.'),
  status: { type: 'string', enum: ['candidate', 'active', 'paused', 'retired'], description: 'Initial lifecycle state for the habit.' },
  cue: text('Observable event or context that initiates the habit.'),
  craving: text('Anticipated desire that makes the response appealing.'),
  response: text('Concrete action performed for the habit.'),
  reward: text('Immediate experience intended to reinforce the response.'),
});

export const habitsListCommandSchema = COMMAND_SCHEMA('habits list command', [], {
  limit: { type: 'integer', minimum: 1, maximum: 1000, description: 'Maximum number of current habits to return.' },
  offset: { type: 'integer', minimum: 0, description: 'Number of current habits to skip before returning results.' },
});

export const habitsScoreCommandSchema = COMMAND_SCHEMA('habits score command', ['habitId', 'scores'], {
  habitId: text('Stable logical identifier of the habit being scored.'),
  scores: { type: 'object', minProperties: 1, description: 'Partial score vector; omitted dimensions retain their existing value.' },
  horizonDays: { type: 'integer', minimum: 1, maximum: 3650, description: 'Scoring horizon in days.' },
  confidence: { type: 'string', enum: ['unknown', 'low', 'medium', 'high'], description: 'Categorical confidence in the inference.' },
  rationale: { type: 'string', minLength: 1, description: 'Explanation of the score inference and uncertainty.' },
  scoredAt: { type: 'string', format: 'date-time', description: 'UTC instant when the score was recorded.' },
});

export const habitsNoteCommandSchema = COMMAND_SCHEMA('habits note command', ['habitId', 'notes'], {
  habitId: text('Stable logical identifier of the observed habit.'),
  notes: text('Free-text contemporaneous observation.'),
  observedAt: { type: 'string', format: 'date-time', description: 'UTC instant when the observation occurred.' },
});

export function createHabitCommands() {
  return [habitsAddCommand, habitsListCommand, habitsScoreCommand, habitsNoteCommand];
}

const habitsAddCommand = {
  apiVersion: 1,
  name: 'habits add',
  command: 'habits add <habit-id>',
  describe: 'Add an Atomic Habits cue/craving/response/reward definition',
  examples: ['vector habits add morning-study --title "Morning study" --objective "Learn consistently" --cue "After coffee" --craving "Feel curious" --response "Read one concept" --reward "Enjoy progress"'],
  supportsCommandFile: true,
  inputSchema: habitsAddCommandSchema,
  builder(yargs) {
    return yargs
      .positional('habit-id', { type: 'string', demandOption: true, description: 'Stable logical ID for the habit.' })
      .option('title', { type: 'string', demandOption: true, description: 'Human-readable habit title.' })
      .option('objective', { type: 'string', demandOption: true, description: 'Desired life direction or outcome.' })
      .option('status', { type: 'string', choices: ['candidate', 'active', 'paused', 'retired'], default: 'candidate', description: 'Initial habit lifecycle state.' })
      .option('cue', { type: 'string', demandOption: true, description: 'Atomic Habits cue.' })
      .option('craving', { type: 'string', demandOption: true, description: 'Atomic Habits craving.' })
      .option('response', { type: 'string', demandOption: true, description: 'Atomic Habits response.' })
      .option('reward', { type: 'string', demandOption: true, description: 'Atomic Habits reward.' });
  },
  parse(argv) {
    return {
      habitId: argv['habit-id'],
      title: argv.title,
      objective: argv.objective,
      status: argv.status ?? 'candidate',
      cue: argv.cue,
      craving: argv.craving,
      response: argv.response,
      reward: argv.reward,
    };
  },
  async run(input, context) {
    assertLogicalId(input.habitId, 'habit ID');
    const inputRecord = {
      namespace: context.namespace,
      logicalType: 'habit',
      logicalId: input.habitId,
      title: assertNonEmpty(input.title, 'title'),
      payload: {
        objective: assertNonEmpty(input.objective, 'objective'),
        status: input.status ?? 'candidate',
        cue: assertNonEmpty(input.cue, 'cue'),
        craving: assertNonEmpty(input.craving, 'craving'),
        response: assertNonEmpty(input.response, 'response'),
        reward: assertNonEmpty(input.reward, 'reward'),
      },
    };
    if (context.dryRun) return { action: 'habits add', persisted: false, habit: inputRecord };
    const result = await context.records.create(inputRecord);
    return { action: 'habits add', habit: result };
  },
};

const habitsListCommand = {
  apiVersion: 1,
  name: 'habits list',
  command: 'habits list',
  describe: 'List current habit definitions',
  examples: ['vector habits list --limit 20'],
  supportsCommandFile: true,
  inputSchema: habitsListCommandSchema,
  builder(yargs) {
    return yargs
      .option('limit', { type: 'number', default: 20, description: 'Maximum number of habits to return.' })
      .option('offset', { type: 'number', default: 0, description: 'Number of habits to skip.' });
  },
  parse(argv) { return { limit: argv.limit, offset: argv.offset }; },
  async run(input, context) {
    return { action: 'habits list', ...(await context.records.list({ namespace: context.namespace, logicalType: 'habit', limit: input.limit, offset: input.offset })) };
  },
};

const habitsScoreCommand = {
  apiVersion: 1,
  name: 'habits score',
  command: 'habits score <habit-id>',
  describe: 'Create or update an inference-oriented habit score vector',
  examples: ['vector habits score morning-study --scores \'{"cognitive":3,"resourceCost":1}\' --confidence medium --rationale "Low-cost learning benefit"'],
  supportsCommandFile: true,
  inputSchema: habitsScoreCommandSchema,
  builder(yargs) {
    return yargs
      .positional('habit-id', { type: 'string', demandOption: true, description: 'Habit logical ID.' })
      .option('scores', { type: 'string', demandOption: true, description: 'JSON object containing one or more score dimensions.' })
      .option('horizon-days', { type: 'number', description: 'Scoring horizon in days.' })
      .option('confidence', { type: 'string', choices: ['unknown', 'low', 'medium', 'high'], description: 'Confidence in the inference.' })
      .option('rationale', { type: 'string', description: 'Explanation of the inference.' })
      .option('scored-at', { type: 'string', description: 'UTC score timestamp.' });
  },
  parse(argv) {
    return {
      habitId: argv['habit-id'],
      scores: parseScorePatch(argv.scores),
      horizonDays: argv['horizon-days'],
      confidence: argv.confidence,
      rationale: argv.rationale,
      scoredAt: argv['scored-at'],
    };
  },
  async run(input, context) {
    const habit = await requireHabit(context, input.habitId);
    const scorePatch = parseScorePatch(input.scores);
    const scoreId = `habit-score.${habit.logicalId}`;
    let score;
    try {
      score = currentVersion(await context.records.getHistory(scoreId, context.namespace), scoreId);
    } catch (error) {
      if (error?.code !== 'NOT_FOUND') throw error;
    }
    const payload = scorePayload({ existing: score, patch: scorePatch, horizonDays: input.horizonDays, confidence: input.confidence, rationale: input.rationale, scoredAt: input.scoredAt ?? context.clock.now() });
    const source = score
      ? { namespace: context.namespace, logicalId: score.logicalId, recordId: score.recordId, version: score.version }
      : { ref: 'score' };
    const target = { namespace: habit.namespace, logicalId: habit.logicalId, recordId: habit.recordId, version: habit.version };
    const operations = score
      ? [{ op: 'update-record', ref: 'score', namespace: context.namespace, logicalId: score.logicalId, input: { expectedVersion: score.version, payload, changeReason: 'Updated inferred habit score.' } }]
      : [{ op: 'create-record', ref: 'score', input: { namespace: context.namespace, logicalType: 'habit-score', logicalId: scoreId, title: `Score for ${habit.logicalId}`, payload } }];
    if (!score) operations.push(relationshipOperation({ ref: 'score-for', predicate: 'scoreFor', source, target, actorId: 'habits-cli', reason: 'Associate inferred habit score with its habit.' }));
    if (context.dryRun) return { action: 'habits score', persisted: false, habitId: habit.logicalId, scoreId, payload, operationCount: operations.length };
    const receipt = await context.mutationPlans.execute({ operations });
    return { action: 'habits score', persisted: true, habitId: habit.logicalId, scoreId, payload, receipt };
  },
};

const habitsNoteCommand = {
  apiVersion: 1,
  name: 'habits note',
  command: 'habits note <habit-id>',
  describe: 'Add a free-text observation linked to a habit',
  examples: ['vector habits note morning-study --notes "The cue happened, but I was distracted."'],
  supportsCommandFile: true,
  inputSchema: habitsNoteCommandSchema,
  builder(yargs) {
    return yargs
      .positional('habit-id', { type: 'string', demandOption: true, description: 'Habit logical ID.' })
      .option('notes', { type: 'string', demandOption: true, description: 'Free-text observation notes.' })
      .option('observed-at', { type: 'string', description: 'UTC observation timestamp.' });
  },
  parse(argv, context) {
    return { habitId: argv['habit-id'], notes: argv.notes, observedAt: argv['observed-at'] ?? context.clock.now() };
  },
  async run(input, context) {
    const habit = await requireHabit(context, input.habitId);
    const observedAt = assertNonEmpty(input.observedAt, 'observedAt');
    const observationId = context.ids?.generate
      ? context.ids.generate('habit-observation_')
      : `habit-observation.${habit.logicalId}.${observedAt.replace(/[^0-9A-Za-z]+/g, '-')}`;
    const operations = [
      {
        op: 'create-record',
        ref: 'observation',
        input: {
          namespace: context.namespace,
          logicalType: 'habit-observation',
          logicalId: observationId,
          title: `Observation for ${habit.logicalId}`,
          content: assertNonEmpty(input.notes, 'notes'),
          payload: { observedAt },
        },
      },
      relationshipOperation({ ref: 'observation-of', predicate: 'observationOf', source: { ref: 'observation' }, target: { namespace: habit.namespace, logicalId: habit.logicalId, recordId: habit.recordId, version: habit.version }, actorId: 'habits-cli', reason: 'Associate free-text observation with its habit.' }),
    ];
    if (context.dryRun) return { action: 'habits note', persisted: false, habitId: habit.logicalId, observationId, operationCount: operations.length };
    const receipt = await context.mutationPlans.execute({ operations });
    return { action: 'habits note', persisted: true, habitId: habit.logicalId, observationId, receipt };
  },
};