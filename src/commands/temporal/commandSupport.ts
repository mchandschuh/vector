import type { FailureEnvelope } from '../../core/output/envelopes.js';
import {
  TEMPORAL_ERROR_CODES,
  temporalFailure,
  type TemporalError,
  type TemporalErrorCode,
} from '../../core/temporal/contracts.js';

const TEMPORAL_ERROR_SET = new Set<string>(TEMPORAL_ERROR_CODES as readonly string[]);

function isFailureEnvelope(value: unknown): value is FailureEnvelope {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as { success?: unknown; error?: unknown };
  if (candidate.success !== false) return false;
  return Boolean(candidate.error && typeof candidate.error === 'object');
}

function defaultMessage(code: TemporalErrorCode): string {
  switch (code) {
    case 'TEMPORAL_SCOPE_INVALID':
      return 'Temporal command input is invalid.';
    case 'TEMPORAL_ROUTE_UNAVAILABLE':
      return 'This write route is not temporal-enabled; no successor was written.';
    default:
      return code;
  }
}

function parseTemporalCodeMessage(message: string): { code: TemporalErrorCode; message: string } | undefined {
  for (const code of TEMPORAL_ERROR_CODES) {
    if (message === code || message.startsWith(`${code}:`)) {
      const remainder = message.slice(code.length).replace(/^:/, '').trim();
      return {
        code,
        message: remainder || defaultMessage(code),
      };
    }
  }
  return undefined;
}

export function temporalFailureFromUnknown(action: string, error: unknown): FailureEnvelope {
  if (error && typeof error === 'object') {
    const candidate = error as {
      temporal?: unknown;
      code?: unknown;
      message?: unknown;
      recovery?: unknown;
      hint?: unknown;
    };

    if (candidate.temporal && typeof candidate.temporal === 'object') {
      const temporal = candidate.temporal as {
        code?: unknown;
        message?: unknown;
        recovery?: unknown;
      };
      if (typeof temporal.code === 'string' && TEMPORAL_ERROR_SET.has(temporal.code)) {
        return temporalFailure(action, {
          code: temporal.code as TemporalErrorCode,
          message: typeof temporal.message === 'string' ? temporal.message : defaultMessage(temporal.code as TemporalErrorCode),
          ...(typeof temporal.recovery === 'string' ? { recovery: temporal.recovery } : {}),
        });
      }
    }

    if (typeof candidate.code === 'string' && TEMPORAL_ERROR_SET.has(candidate.code)) {
      const recovery = typeof candidate.recovery === 'string'
        ? candidate.recovery
        : typeof candidate.hint === 'string'
          ? candidate.hint
          : undefined;
      return temporalFailure(action, {
        code: candidate.code as TemporalErrorCode,
        message: typeof candidate.message === 'string' ? candidate.message : defaultMessage(candidate.code as TemporalErrorCode),
        ...(recovery ? { recovery } : {}),
      });
    }
  }

  if (error instanceof Error) {
    const parsed = parseTemporalCodeMessage(error.message);
    if (parsed) {
      return temporalFailure(action, parsed);
    }
  }

  return temporalFailure(action, {
    code: 'TEMPORAL_SCOPE_INVALID',
    message: defaultMessage('TEMPORAL_SCOPE_INVALID'),
  });
}

export function temporalRouteUnavailable(action = 'temporal route unavailable'): FailureEnvelope {
  return temporalFailure(action, {
    code: 'TEMPORAL_ROUTE_UNAVAILABLE',
    message: defaultMessage('TEMPORAL_ROUTE_UNAVAILABLE'),
    recovery: 'Use the lifecycle-enabled core façade or complete the route migration.',
  });
}

export function temporalExitCode(result: unknown): number | undefined {
  return isFailureEnvelope(result) ? 1 : undefined;
}

export function temporalFailureResult(action: string, error: TemporalError): FailureEnvelope {
  return temporalFailure(action, error);
}