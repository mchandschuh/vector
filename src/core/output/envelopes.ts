/**
 * Result envelope types for CLI output.
 */

export interface ErrorDetail {
  code: string;
  message: string;
  details?: unknown;
  hint?: string;
}

export interface SuccessEnvelope<T = unknown> {
  success: true;
  action: string;
  result: T;
}

export interface FailureEnvelope {
  success: false;
  action: string;
  error: ErrorDetail;
}

export type Envelope<T = unknown> = SuccessEnvelope<T> | FailureEnvelope;

/**
 * Create a success envelope.
 */
export function success<T>(action: string, result: T): SuccessEnvelope<T> {
  return { success: true, action, result };
}

/**
 * Create a failure envelope.
 */
export function failure(action: string, error: ErrorDetail): FailureEnvelope {
  return { success: false, action, error };
}
