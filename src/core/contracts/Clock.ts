/**
 * Clock abstraction for time-related operations.
 * Allows for testable time-dependent functionality.
 */
export interface Clock {
  /**
   * Get the current time as an ISO string.
   */
  now(): string;

  /**
   * Get the current time as a Date object.
   */
  nowDate(): Date;
}

/**
 * System clock implementation using the actual system time.
 */
export class SystemClock implements Clock {
  now(): string {
    return new Date().toISOString();
  }

  nowDate(): Date {
    return new Date();
  }
}