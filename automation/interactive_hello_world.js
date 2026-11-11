#!/usr/bin/env node
/**
 * Small, operator-facing proof of the real-agent Hello World path.
 *
 * This is intentionally narrower than the SDLC workflow: it keeps the
 * originating command and human language answer in this process, gives one
 * real Cline ACT session a disposable Git worktree, and independently runs
 * the resulting candidate. It does not persist Vector records, merge/push,
 * or treat the agent's response as execution evidence.
 */
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import * as readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';

import { readDefaultProviderSettings } from './lib/sdk_loader.js';
import { createClineClient } from './lib/cline_sdk_client.js';
import { IsolatedRunner } from '../modules/sdlc/src/IsolatedRunner.ts';

const exec = promisify(execFile);
const COMMAND_PATTERN = /\b(?:build|create|make)\b.*\bhello[ -]world\b/i;
const SUPPORTED_LANGUAGES = Object.freeze(['javascript', 'python']);

export function parseArgs(argv) {
  const args = { command: null, language: null, provider: null, model: null, help: false };
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (value === '--help' || value === '-h') args.help = true;
    else if (value === '--command') args.command = requiredValue(argv, ++index, value);
    else if (value === '--language') args.language = requiredValue(argv, ++index, value);
    else if (value === '--provider') args.provider = requiredValue(argv, ++index, value);
    else if (value === '--model') args.model = requiredValue(argv, ++index, value);
    else throw new Error(`Unknown option: ${value}`);
  }
  return args;
}

export function normalizeLanguage(value) {
  const normalized = String(value ?? '').trim().toLowerCase();
  const aliases = { js: 'javascript', node: 'javascript', py: 'python', python3: 'python' };
  const language = aliases[normalized] ?? normalized;
  if (!SUPPORTED_LANGUAGES.includes(language)) {
    throw new Error(`Unsupported language '${value}'. Choose javascript or python.`);
  }
  return language;
}

export function helloWorldSpec(language) {
  const normalized = normalizeLanguage(language);
  if (normalized === 'javascript') return { language: normalized, file: 'index.js', command: 'node', args: ['index.js'] };
  return { language: normalized, file: 'main.py', command: 'python3', args: ['main.py'] };
}

export function isSupportedCommand(command) {
  return COMMAND_PATTERN.test(String(command ?? '').trim());
}

function requiredValue(argv, index, option) {
  const value = argv[index];
  if (!value || value.startsWith('--')) throw new Error(`${option} requires a value.`);
  return value;
}

function printHelp() {
  console.log(`Usage: node --import tsx automation/interactive_hello_world.js [options]

Ask a human for an originating command and language, then use one real Cline
ACT session to create a Hello World candidate in a disposable Git worktree.

Options:
  --command <text>   Supply the command instead of being prompted
  --language <name>  Supply the answer instead of being prompted
  --provider <id>    Override the configured Cline provider
  --model <id>       Override the configured Cline model
  -h, --help         Show this help

Supported command shape: build/create/make ... hello world
Supported languages: javascript, python
`);
}

async function ask(rl, prompt) {
  const value = (await rl.question(prompt)).trim();
  if (!value) throw new Error('A non-empty answer is required.');
  return value;
}

async function git(cwd, args) {
  const { stdout } = await exec('git', args, {
    cwd,
    env: { PATH: process.env.PATH ?? '' },
    encoding: 'utf8',
    maxBuffer: 1024 * 1024,
  });
  return stdout.trim();
}

async function createRepository() {
  const repository = await mkdtemp(join(tmpdir(), 'vector-interactive-hello-'));
  await git(repository, ['init', '--quiet']);
  await git(repository, ['-c', 'user.name=Interactive Hello World', '-c', 'user.email=hello-world@invalid', 'commit', '--allow-empty', '--quiet', '-m', 'fixture base']);
  return repository;
}

function agentPrompt({ command, language, spec }) {
  const fileRule = language === 'javascript'
    ? 'The file must contain a minimal console.log("Hello World") implementation.'
    : 'The file must contain a minimal print("Hello World") implementation.';
  return [
    'You are the implementation agent for a tightly bounded Hello World task.',
    'Work only inside the assigned isolated workspace.',
    `The human-originating command is: ${JSON.stringify(command)}`,
    `The human selected language is: ${language}`,
    `Create exactly the minimal application file ${spec.file}.`,
    fileRule,
    `The host will independently run: ${spec.command} ${spec.args.join(' ')}`,
    'Do not ask another human question, answer a question, modify Vector/PostgreSQL, access the network, or create files outside the workspace.',
    'Do not commit Git changes; the runner host owns the candidate commit.',
    'Do not claim that the application passed. Stop after the file is present and explain briefly what you changed.',
  ].join('\n');
}

async function executeCandidate({ repository, baseOid, command, language, agentConfig }) {
  const spec = helloWorldSpec(language);
  let sessionId = null;
  let finishReason = null;
  let telemetryDirectory = null;
  let execution = null;
  const runner = new IsolatedRunner({
    allowedCommands: [spec.command],
    timeoutMs: 10_000,
    maxOutputBytes: 16_384,
    maxCommands: 1,
  });
  try {
    const capture = await runner.execute(repository, baseOid, {
      async run(gateway) {
        const sdk = await import('@cline/sdk');
        const cline = await createClineClient(sdk, { clientName: 'interactive-hello-world', backendMode: 'local' });
        try {
          const started = await cline.start({
            prompt: agentPrompt({ command, language, spec }),
            config: {
              providerId: agentConfig.provider,
              apiKey: agentConfig.apiKey,
              modelId: agentConfig.model,
              systemPrompt: 'You are Cline, an AI coding agent working on one bounded Hello World implementation.',
              mode: 'act',
              cwd: gateway.workspace,
              workspaceRoot: gateway.workspace,
              enableTools: true,
              enableSpawnAgent: false,
              enableAgentTeams: false,
            },
            interactive: false,
          });
          sessionId = started.sessionId ?? null;
          finishReason = started.result?.finishReason ?? null;
          if (finishReason !== 'completed') throw new Error(`Cline ACT session ended with '${finishReason ?? 'unknown'}'.`);
        } finally {
          if (sessionId) await cline.stop?.(sessionId).catch(() => {});
          await cline.dispose?.('interactive Hello World finished').catch(() => {});
        }
        const status = await git(gateway.workspace, ['status', '--porcelain']);
        if (!status) throw new Error('The agent produced no uncommitted candidate changes.');
        await gateway.run({ command: spec.command, args: spec.args });
        await gateway.commit(`interactive Hello World (${language})`);
      },
    }, async ({ workspace, capture: observedCapture }) => {
      telemetryDirectory = dirname(observedCapture.eventsPath);
      if (!observedCapture.changedPaths.includes(spec.file)) throw new Error(`Agent did not create expected file '${spec.file}'.`);
      // The runner owns candidate capture. This host-side observation is kept
      // separate because the generic runner deliberately stores only a safe
      // output digest, while this prototype prints the exact bounded result.
      const result = await exec(spec.command, spec.args, {
        cwd: workspace,
        env: { PATH: process.env.PATH ?? '', HOME: workspace },
        encoding: 'utf8',
        timeout: 10_000,
        maxBuffer: 16_384,
      }).catch((error) => ({ stdout: error.stdout ?? '', stderr: error.stderr ?? '', code: error.code ?? 1 }));
      const terminalOutput = `${result.stdout}${result.stderr}`;
      execution = {
        command: [spec.command, ...spec.args],
        exitCode: typeof result.code === 'number' ? result.code : 0,
        output: terminalOutput,
        exactHelloWorld: result.code === undefined && terminalOutput.trim() === 'Hello World',
      };
    });
    return { capture, execution, agent: { sessionId, finishReason }, telemetryDirectory };
  } finally {
    if (telemetryDirectory) await rm(telemetryDirectory, { recursive: true, force: true });
  }
}

export async function run(options = {}) {
  const defaults = readDefaultProviderSettings();
  const command = options.command?.trim();
  if (!command || !isSupportedCommand(command)) throw new Error('This prototype supports a command containing build/create/make and hello world.');
  const language = normalizeLanguage(options.language);
  const model = options.model?.trim() || defaults.modelId;
  if (!model) throw new Error("No Cline model configured. Pass --model or authenticate with 'cline auth'.");
  const repository = await createRepository();
  try {
    const baseOid = await git(repository, ['rev-parse', 'HEAD']);
    return {
      command,
      language,
      repository,
      ...(await executeCandidate({
        repository,
        baseOid,
        command,
        language,
        agentConfig: { provider: options.provider?.trim() || defaults.providerId || 'openrouter', apiKey: defaults.apiKey ?? '', model },
      })),
    };
  } finally {
    await rm(repository, { recursive: true, force: true });
  }
}

export async function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);
  if (options.help) return printHelp();
  const rl = readline.createInterface({ input, output });
  try {
    const command = options.command ?? await ask(rl, 'Original command: ');
    if (!isSupportedCommand(command)) throw new Error('This prototype supports a command containing build/create/make and hello world.');
    console.log(`Captured originating command: ${command}`);
    const languageAnswer = options.language ?? await ask(rl, 'Which language should I use? [javascript/python] ');
    const language = normalizeLanguage(languageAnswer);
    console.log(`Human answer recorded: ${language}`);
    console.log('Starting one real Cline ACT implementation in a disposable Git worktree...');
    const result = await run({ ...options, command, language });
    console.log(JSON.stringify({
      status: result.execution?.exactHelloWorld ? 'passed' : 'failed',
      command: result.command,
      humanAnswer: result.language,
      agent: result.agent,
      candidateCommit: result.capture.oid,
      changedPaths: result.capture.changedPaths,
      terminal: result.execution,
      cleanup: { temporaryRepositoryRemoved: !existsSync(result.repository) },
    }, null, 2));
    if (!result.execution?.exactHelloWorld) process.exitCode = 1;
  } finally {
    rl.close();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((error) => {
    console.error(`interactive Hello World failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  });
}