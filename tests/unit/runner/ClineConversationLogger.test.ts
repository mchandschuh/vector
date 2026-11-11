import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { describe, expect, it } from 'vitest';
import { ClineConversationLogger } from '../../../src/runner/ClineConversationLogger.mjs';

describe('ClineConversationLogger', () => {
  it('persists completed prompts, model messages, tool calls, and tool responses while omitting streaming noise and secrets', () => {
    const root = mkdtempSync(join(tmpdir(), 'cline-conversation-'));
    try {
      const dir = join(root, 'private'); mkdirSync(dir);
      const logger = new ClineConversationLogger({ runId: 'run', ownerId: 'owner', path: join(dir, 'conversation.jsonl') });
      logger.record({ kind: 'session_start', systemPrompt: 'System policy.', prompt: 'Transient bounded context.', apiKey: 'sk-secret' });
      logger.record({ kind: 'stream', event: 'content_update', text: 'delta' });
      logger.record({ kind: 'model_message', text: 'Read bounded context.' });
      logger.record({ kind: 'model_tool_call', operationId: 'tool.read', input: { value: 'exact-input' } });
      logger.record({ kind: 'tool_response', operationId: 'tool.read', output: { status: 'rejected', reasonCode: 'FIELD_INVALID' } });
      const descriptor = logger.close('failed');
      const content = readFileSync(join(dir, 'conversation.jsonl'), 'utf8');
      expect(content).toContain('System policy.');
      expect(content).toContain('Transient bounded context.');
      expect(content).toContain('exact-input');
      expect(content).toContain('FIELD_INVALID');
      expect(content).not.toContain('delta');
      expect(content).not.toContain('sk-secret');
      expect(descriptor.status).toBe('failed');
      expect(descriptor.persistedEventCount).toBe(4);
    } finally { rmSync(root, { recursive: true, force: true }); }
  });
});