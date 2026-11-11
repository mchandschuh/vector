import { describe, expect, it } from 'vitest';
import {
  failure,
  success,
  type FailureEnvelope,
  type SuccessEnvelope,
} from '../../../src/core/output/envelopes.js';

describe('output envelopes', () => {
  it('success() creates a success envelope', () => {
    const result = { id: 'rec_123' };
    const envelope = success('get', result);

    const expected: SuccessEnvelope<typeof result> = {
      success: true,
      action: 'get',
      result,
    };

    expect(envelope).toEqual(expected);
  });

  it('failure() creates a failure envelope', () => {
    const envelope = failure('search', {
      code: 'NOT_FOUND',
      message: 'Record not found',
      details: { logicalId: 'log_missing' },
      hint: 'Run vector list --namespace default',
    });

    const expected: FailureEnvelope = {
      success: false,
      action: 'search',
      error: {
        code: 'NOT_FOUND',
        message: 'Record not found',
        details: { logicalId: 'log_missing' },
        hint: 'Run vector list --namespace default',
      },
    };

    expect(envelope).toEqual(expected);
  });
});
